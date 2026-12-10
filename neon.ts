import { defineConfig } from '@neon/config/v1';

const required = (name: string) => ({value:process.env[name],required:true as const});
export default defineConfig({
    auth: true,
    buckets: {'pixi-snapshots':{access:'private'},'pixi-media':{access:'public_read'}},
    functions: {
        playground: {
            name:'Playground API', source:'release/function', bundler:'none',
            env:{
                RUNTIME_DATABASE_URL:required('RUNTIME_DATABASE_URL'),
                APP_ORIGIN:required('APP_ORIGIN'), MEDIA_ORIGIN:required('MEDIA_ORIGIN'),
                SNAPSHOT_BUCKET:required('SNAPSHOT_BUCKET'), MEDIA_BUCKET:required('MEDIA_BUCKET'),
                AUTH_ISSUER:required('AUTH_ISSUER'), AUTH_ALGORITHM:required('AUTH_ALGORITHM'),
                AUTH_JWKS_URL:required('AUTH_JWKS_URL'), AUTH_AUDIENCE:{value:process.env.AUTH_AUDIENCE,required:false},
                CF_ZONE_ID:required('CF_ZONE_ID'), CF_PURGE_TOKEN:required('CF_PURGE_TOKEN'),
                RELEASE_ID:required('RELEASE_ID'),
                PUBLIC_WRITES_ENABLED:process.env.PUBLIC_WRITES_ENABLED || 'false',
                APPROVED_SMOKE_SUBJECT:{value:process.env.APPROVED_SMOKE_SUBJECT,required:false}
            }
        }
    }
});
