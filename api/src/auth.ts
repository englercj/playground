import {createRemoteJWKSet,jwtVerify} from 'jose';
import {HttpError} from './accounting.js';

export interface Identity { subject:string; displayName:string; }
export type Verifier=(token:string)=>Promise<Identity>;
export function jwtVerifier(issuer:string,jwks:string,algorithm:string,audience?:string):Verifier {
  if (!['RS256','RS384','RS512','PS256','ES256','EdDSA'].includes(algorithm)) throw Error('Unsupported JWT signing algorithm');
  const keys=createRemoteJWKSet(new URL(jwks));
  return async token=>{
    try {
      const {payload}=await jwtVerify(token,keys,{issuer,algorithms:[algorithm],audience,
        requiredClaims:['sub','exp','iat'],clockTolerance:5});
      if (typeof payload.sub!=='string' || !payload.sub || payload.sub.length>512 ||
        typeof payload.iat!=='number' || payload.iat>Date.now()/1000+5 ||
        payload.role==='anonymous' || payload.role==='anon' || payload.is_anonymous===true || payload.isAnonymous===true) throw Error();
      const publicName=payload.name??payload.preferred_username;
      const name=typeof publicName==='string' && publicName.trim() ? publicName.trim() : 'Creator';
      return {subject:payload.sub,displayName:[...name].slice(0,120).join('')};
    } catch(error) {
      if ((error as {code?:string})?.code==='ERR_JWKS_TIMEOUT' || error instanceof TypeError)
        throw new HttpError(503,'auth_unavailable','GitHub session verification is temporarily unavailable');
      throw new HttpError(401,'identity','Sign in with GitHub');
    }
  };
}
export async function identity(request:Request,verify:Verifier) {
  const match=/^Bearer ([^\s]+)$/i.exec(request.headers.get('authorization')??'');
  if (!match) throw new HttpError(401,'identity','Sign in with GitHub');
  return verify(match[1]);
}
