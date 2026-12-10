import pg from 'pg';
import {jwtVerifier} from './auth.js';
import {limits} from './accounting.js';
import {handler} from './handler.js';
import {deployedStore,required} from './storage.js';

export function environmentHandler() {
  const configured={...limits};
  for (const name of Object.keys(configured) as (keyof typeof limits)[]) {
    const key='LIMIT_'+name.replace(/[A-Z]/g,c=>'_'+c).toUpperCase();
    if (process.env[key]) {
      const value=Number(process.env[key]);
      if (!Number.isSafeInteger(value)||value<1||value>limits[name]) throw Error('Invalid '+key);
      configured[name]=value;
    }
  }
  return handler({
    pool:new pg.Pool({connectionString:required('RUNTIME_DATABASE_URL'),max:5,connectionTimeoutMillis:10000}),
    appOrigin:new URL(required('APP_ORIGIN')).origin,mediaOrigin:new URL(required('MEDIA_ORIGIN')).origin,
    store:deployedStore(),limits:configured,publicWritesEnabled:process.env.PUBLIC_WRITES_ENABLED==='true',
    approvedSmokeSubject:process.env.APPROVED_SMOKE_SUBJECT
  }, jwtVerifier(required('AUTH_ISSUER'),required('AUTH_JWKS_URL'),required('AUTH_ALGORITHM'),process.env.AUTH_AUDIENCE),
  fields=>console.info(JSON.stringify(fields)));
}
let app:ReturnType<typeof handler>;
export default {fetch(request:Request) { app??=environmentHandler(); return app(request); }};
