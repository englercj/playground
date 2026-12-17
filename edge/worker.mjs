import { AwsClient } from 'aws4fetch';
import mediaTypes from '../shared/src/media.json' with {type:'json'};

const collection = '/api/v2/playgrounds';
const previewPolicy = [
    "default-src 'none'", "script-src 'self' https: blob: 'unsafe-inline' 'unsafe-eval'",
    "style-src 'unsafe-inline'", "img-src blob: data: https:", "connect-src blob: https: wss:",
    "media-src blob: data: https:", "font-src blob: data: https:", "frame-src about:", "frame-ancestors 'self'",
    "object-src 'none'", "base-uri 'none'", "form-action 'none'", "sandbox allow-scripts"
].join('; ');

function shellPolicy(env) {
    return ["default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "worker-src 'self' blob:",
        "style-src 'self' 'unsafe-inline'", "frame-src 'self'", "font-src 'self' data:",
        "img-src 'self' data: blob: " + env.MEDIA_ORIGIN, "connect-src 'self' https://data.jsdelivr.com https://cdn.jsdelivr.net "  + (env.NEON_AUTH_BASE_URL ? new URL(env.NEON_AUTH_BASE_URL).origin : ''),
        "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join('; ');
}

function error(status) {
    return Response.json({error: status === 404 ? 'Not found' : status === 405 ? 'Method not allowed' : 'Origin unavailable'}, {status, headers:{'cache-control':'no-store'}});
}

function decodeSlug(segment) {
    if (!segment || segment.includes('/')) return null;
    let slug;
    try { slug = decodeURIComponent(segment); } catch { return null; }
    if (!slug || slug.length > 255 || slug === '.' || slug === '..' || /[/\\\p{Cc}]/u.test(slug)) return null;
    return encodeURIComponent(slug);
}

async function readObject(request, env, route, cache, upstream) {
    const {origin, pathname} = new URL(request.url);
    const canonical = new Request(origin + pathname);
    const cached = await cache.match(canonical);
    let object = cached;
    if (!cached) {
        const endpoint = new URL(env.AWS_ENDPOINT_URL_S3);
        endpoint.pathname = endpoint.pathname.replace(/\/$/, '') + '/' + encodeURIComponent(route.bucket) + '/' + route.key.split('/').map(encodeURIComponent).join('/');
        let get = new Request(endpoint, {redirect:'manual', cache:'no-store'});
        if (route.private) {
            const signer = new AwsClient({accessKeyId:env.SNAPSHOT_ACCESS_KEY_ID, secretAccessKey:env.SNAPSHOT_SECRET_ACCESS_KEY, region:env.AWS_REGION, service:'s3'});
            get = await signer.sign(get);
        }
        const originResponse = await upstream(new Request(get,{signal:AbortSignal.timeout(10000)}));
        if (originResponse.status !== 200) return error(originResponse.status === 404 ? 404 : 502);
        const headers = new Headers({'content-type':route.type,'cache-control':'public, max-age=' + (route.private ? 60 : 2592000),'x-content-type-options':'nosniff'});
        for (const name of ['etag','content-length','last-modified']) {
            const value = originResponse.headers.get(name);
            if (value) headers.set(name, value);
        }
        let body = originResponse.body;
        if (route.private) {
            let digest=originResponse.headers.get('x-amz-meta-sha256');
            if (!digest || !/^[a-f0-9]{64}$/.test(digest)) {
                const bytes=await originResponse.arrayBuffer();
                digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
                body=bytes;
            }
            headers.set('etag','"'+digest+'"');
        } else headers.set('access-control-allow-origin', '*');
        object = new Response(body, {headers});
        // Finish filling this edge before acknowledging the miss, including for HEAD.
        await cache.put(canonical, object.clone());
    }
    const headers = new Headers(object.headers);
    headers.set('cache-control', route.private ? 'public, max-age=0, must-revalidate' : 'public, max-age=86400');
    headers.set('x-playground-cache', cached ? 'HIT' : 'MISS');
    headers.set('x-playground-origin', cached ? 'edge' : 'object-storage');
    const tag=headers.get('etag')?.replace(/^W\//,'');
    const validators=request.headers.get('if-none-match')?.split(',').map(value=>value.trim().replace(/^W\//,''));
    if (validators?.includes('*') || (tag && validators?.includes(tag))) return new Response(null,{status:304,headers});
    return new Response(request.method === 'HEAD' ? null : object.body,{headers});
}

async function api(request, env, upstream) {
    const url = new URL(request.url);
    const target = new URL(env.NEON_FUNCTION_URL);
    target.pathname = target.pathname.replace(/\/$/, '') + url.pathname;
    target.search = url.search;
    const headers = new Headers();
    for (const key of ['authorization','origin','content-type','accept','if-match','if-none-match']) {
        if (request.headers.has(key)) headers.set(key, request.headers.get(key));
    }
    const response = await upstream(new Request(target,{method:request.method,headers,body:request.body,redirect:'manual',cache:'no-store', ...(request.body ? {duplex:'half'} : {})}));
    const outgoing = new Headers({'cache-control':'no-store','x-content-type-options':'nosniff'});
    for (const key of ['content-type','etag','retry-after','x-request-id']) if (response.headers.has(key)) outgoing.set(key,response.headers.get(key));
    return new Response(response.body,{status:response.status,headers:outgoing});
}

export async function routeRequest(request, env, cache, upstream) {
    const url = new URL(request.url);
    const canonical = url.origin===env.CANDIDATE_ORIGIN ? env.APP_ORIGIN : url.origin===env.CANDIDATE_MEDIA_ORIGIN ? env.MEDIA_ORIGIN : null;
    if (canonical) {
        const mapped = new Request(canonical+url.pathname+url.search, request);
        if (mapped.headers.get('origin')===env.CANDIDATE_ORIGIN) mapped.headers.set('origin',env.APP_ORIGIN);
        return routeRequest(mapped,env,cache,upstream);
    }
    const read = ['GET','HEAD'].includes(request.method);
    if (url.origin === env.ALTERNATE_ORIGIN) {
        if (!read) return error(405);
        return Response.redirect(env.APP_ORIGIN + url.pathname + url.search,308);
    }
    if (url.origin === env.MEDIA_ORIGIN) {
        if (!read) return error(405);
        const match = /^\/v1\/[A-Za-z0-9_-]{1,160}\.([a-z0-9]+)$/.exec(url.pathname);
        if (!match || !Object.hasOwn(mediaTypes,match[1]) || url.search) return error(404);
        return readObject(request,env,{key:url.pathname.slice(1),bucket:env.MEDIA_BUCKET,type:mediaTypes[match[1]],private:false},cache,upstream);
    }
    if (url.origin !== env.APP_ORIGIN) return error(404);
    if (url.pathname === '/environment.json' && read) return Response.json({authUrl:env.NEON_AUTH_BASE_URL,mediaOrigin:env.MEDIA_ORIGIN,release:env.RELEASE_ID},{headers:{'cache-control':'no-store'}});
    if (url.pathname.startsWith('/api/')) {
        if (read && url.pathname.startsWith(collection + '/') && !url.pathname.slice(collection.length + 1).includes('/')) {
            const slug = decodeSlug(url.pathname.slice(collection.length + 1));
            if (!slug || url.search) return error(404);
            if (collection + '/' + slug !== url.pathname) return Response.redirect(env.APP_ORIGIN + collection + '/' + slug,308);
            return readObject(request,env,{key:'snapshots/v1/'+slug+'.json',bucket:env.SNAPSHOT_BUCKET,type:'application/json',private:true},cache,upstream);
        }
        if (read && url.pathname === collection && !url.search) return readObject(request,env,{key:'feeds/v1/discover.json',bucket:env.SNAPSHOT_BUCKET,type:'application/json',private:true},cache,upstream);
        return api(request,env,upstream);
    }
    if (!read) return error(405);
    const navigation = url.pathname === '/' || url.pathname === '/index.html' || (!/\.[^/]+$/.test(url.pathname) && !url.pathname.startsWith('/assets/')) || url.pathname.startsWith('/p/') || url.pathname.startsWith('/u/');
    const asset = await env.ASSETS.fetch(new Request(navigation ? env.APP_ORIGIN + '/index.html' : url.href, {method:request.method}));
    const headers = new Headers(asset.headers);
    const isPreview = url.pathname === '/preview.html';
    if (isPreview || navigation) {
        const localMedia = url.hostname==='127.0.0.1' ? ' '+env.MEDIA_ORIGIN : '';
        headers.set('content-security-policy',isPreview ? previewPolicy.replace('img-src blob:', 'img-src'+localMedia+' blob:').replace('connect-src blob:', 'connect-src'+localMedia+' blob:') : shellPolicy(env));
        headers.set('cache-control','public, no-cache, no-transform');
        headers.set('referrer-policy','no-referrer');
        headers.set('permissions-policy','camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    }
    headers.set('x-content-type-options','nosniff');
    if (url.pathname.startsWith('/runner/') || url.pathname.startsWith('/packs/')) headers.set('access-control-allow-origin','*');
    return new Response(asset.body,{status:asset.status,headers});
}

export default {
    async fetch(request, env) {
        let result;
        try { result = await routeRequest(request, env, caches.default, fetch); }
        catch { result = error(502); }
        if (env.APP_ORIGIN !== 'https://staging.pixiplayground.com') return result;
        const response = new Response(result.body, result);
        response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
        return response;
    }
};
