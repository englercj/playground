import mediaTypes from './media.json' with {type:'json'};
export const uploadExtensions=Object.keys(mediaTypes).map(ext=>'.'+ext);
export function uploadType(path:string) {
  const name=path.split('/').at(-1)!;
  const dot=name.lastIndexOf('.');
  const key=name.slice(dot+1).toLowerCase();
  if(dot<=0||!Object.hasOwn(mediaTypes,key))return null;
  return {extension:'.'+key,mime:mediaTypes[key as keyof typeof mediaTypes]};
}
import {entrySource,orbitSource} from './starter.js';
export type ClassicRuntime = {kind: 'classic'; selector: string; url: string | null; resolvedFrom?:string; artifact?:{url:string;sha256:string}; declarations?:{url:string;sha256:string}};
export type CdnRuntime = {kind:'cdn'; version:string; file:string; digest:string};
export function supportedPixiVersion(version:string) {
    const match=/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.exec(version);
    if(!match||version.length>100)return false;
    const [,major,minor,patch,prerelease]=match;
    return +major>4 || (+major===4 && (+minor>0 || +patch>3 || (+patch===3&&!prerelease)));
}
export const cdnRuntimeUrl=(runtime:CdnRuntime)=>'https://cdn.jsdelivr.net/npm/pixi.js@'+runtime.version+runtime.file;
export function isPixiCdnScript(url:unknown):url is string {
  const match=typeof url==='string'&&/^https:\/\/cdn\.jsdelivr\.net\/npm\/pixi\.js@([^/]+)\/(?:bin|dist(?:\/browser)?)\/pixi(?:\.min)?\.js$/.exec(url);
  return !!match&&supportedPixiVersion(match[1]);
}
export type CatalogRuntime = {kind: 'catalog'; name: string; version: string; digest: string};
export type Dependency =
  | {kind: 'npm'; name: string; version: string; url: string; typesUrl?:string}
  | {kind: 'module'; name: string; url: string}
  | {kind: 'classic'; url: string; sourceId?: number; ordinal?: number}
  | (CatalogRuntime & {url: string; typesUrl: string; typesDigest: string; requiresPixi?:string});
export type Asset = {url: string; id?: string; mime?: string; digest?: string};
export interface ProjectDocument {
  schemaVersion: 1; mode: 'module' | 'classic'; entry: string;
  files: Record<string, string>; directories?: string[];
  runtime: ClassicRuntime | CatalogRuntime | CdnRuntime; packages: Dependency[];
  assets: Record<string, Asset>;
  settings: {live: boolean; width?: number; height?: number; [key: string]: unknown};
  [key: string]: unknown;
}
export const pixiPack = {
  kind: 'catalog' as const, name: 'pixi.js', version: '8.23.0',
  digest: '80c1bfa29b207c611b66551f92de5b368b7c0e457b835682907dec274af21bd9',
  typesDigest: 'a820c62e9ec578242dbb8f90f33cf463e3da4ef3eb93d5b1cda2e59b590200b8'
};
// Keep accepting the original catalog pin in saved documents.
export const defaultRuntime:CdnRuntime={
  kind:'cdn',version:pixiPack.version,file:'/dist/pixi.min.mjs',digest:pixiPack.digest
};
export function starterDocument(): ProjectDocument {
  return {
    schemaVersion: 1, mode: 'module', entry: 'src/main.ts',
    files: {'src/main.ts':entrySource,'src/orbit.ts':orbitSource},
    directories: ['src'], runtime: {...defaultRuntime}, packages: [], assets: {}, settings: {live: true}
  };
}

export function validateTitle(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || [...value.trim()].length > 120)
    throw Error('Enter a title between 1 and 120 characters.');
  return value.trim();
}
export function validatePath(path: unknown): string {
  if (typeof path !== 'string' || path.length > 1024 || path.split('/').some(segment =>
    !segment || segment.length > 255 || segment.trim() !== segment || segment === '.' || segment === '..' ||
    /[\\\u0000-\u001f\u007f<>:"|?*]/.test(segment) || /[.]$/.test(segment) ||
    /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(segment) ||
    ['__proto__', 'prototype', 'constructor'].includes(segment))) throw Error('Invalid project path.');
  if (path !== path.normalize('NFC')) throw Error('Use a Unicode-normalized path.');
  return path;
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function httpsUrl(value: unknown): string {
  if (typeof value !== 'string' || value.length > 4096) throw Error('Enter an HTTPS URL.');
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password) throw Error('Enter an HTTPS URL without credentials.');
  return url.href;
}
export function validateDocument(value: unknown, options: {allowOversized?: boolean} = {}): ProjectDocument {
  if (!record(value) || value.schemaVersion !== 1 || !['module','classic'].includes(String(value.mode)) ||
      !record(value.files) || typeof value.entry !== 'string' || !Object.hasOwn(value.files,value.entry) ||
      !/\.[jt]s$/i.test(value.entry) || !record(value.assets) || !record(value.runtime) ||
      !record(value.settings) || typeof value.settings.live !== 'boolean' || !Array.isArray(value.packages) ||
      (value.directories !== undefined && !Array.isArray(value.directories))) throw Error('Invalid project document.');
  const nodes = new Map<string,{path:string, folder:boolean}>();
  function add(path: string, folder: boolean) {
    validatePath(path);
    let current = '';
    const parts = path.split('/');
    for (const [i, part] of parts.entries()) {
      current += (i ? '/' : '') + part;
      const isDirectory = folder || i < parts.length - 1;
      const key = current.toLowerCase();
      const other = nodes.get(key);
      if (other && (other.path !== current || !other.folder || !isDirectory))
        throw Error('Conflicting path: ' + current);
      nodes.set(key,{path:current,folder:isDirectory});
    }
  }
  let sourceBytes = 0;
  for (const [path, source] of Object.entries(value.files)) {
    add(path,false);
    if (typeof source !== 'string' || !/\.(?:js|ts|css|json)$/i.test(path)) throw Error('Unsupported source file.');
    sourceBytes += new TextEncoder().encode(source).length;
  }
  if (Object.keys(value.files).length > 64 || (!options.allowOversized && sourceBytes > 512*1024))
    throw Error('Projects support 64 files and 512 KiB of source.');
  const directories = value.directories ?? [];
  if (new Set(directories).size !== directories.length) throw Error('Duplicate folder.');
  for (const path of directories) add(path,true);
  for (const [path, asset] of Object.entries(value.assets)) {
    add(path,false);
    if (!record(asset)) throw Error('Invalid asset.');
    httpsUrl(asset.url);
    if (asset.id !== undefined && (typeof asset.id !== 'string' || !asset.id ||
        typeof asset.mime !== 'string' || typeof asset.digest !== 'string')) throw Error('Invalid published asset.');
  }
  const runtime = value.runtime;
  if(runtime.kind==='cdn'){
    if(typeof runtime.version!=='string'||!supportedPixiVersion(runtime.version)||typeof runtime.file!=='string'||
        !/^\/(?:bin|dist(?:\/browser)?)\/pixi(?:\.min)?\.m?js$/.test(runtime.file)||
        (value.mode==='classic'&&runtime.file.endsWith('.mjs'))||typeof runtime.digest!=='string'||!/^[a-f0-9]{64}$/.test(runtime.digest))throw Error('Invalid CDN runtime pin.');
  } else if (value.mode === 'module') {
    if (runtime.kind !== 'catalog' || runtime.name !== pixiPack.name || runtime.version !== pixiPack.version ||
        runtime.digest !== pixiPack.digest) throw Error('Unsupported Pixi runtime pin.');
  } else if (runtime.kind !== 'classic' || typeof runtime.selector !== 'string' ||
             (runtime.url !== null && typeof runtime.url !== 'string')) throw Error('Invalid legacy runtime.');
  if (runtime.kind === 'classic' && runtime.artifact !== undefined) {
    const art=runtime.artifact;
    if (!record(art) || typeof art.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(art.sha256) ||
      (art.url !== '/legacy/pixi/'+art.sha256+'.js'&&!isPixiCdnScript(art.url))) throw Error('Invalid legacy runtime artifact.');
  }
  const names = new Set(['pixi.js']);
  if (runtime.kind === 'classic' && runtime.declarations !== undefined) {
    const types=runtime.declarations;
    if (!record(types) || typeof types.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(types.sha256) ||
      types.url !== '/legacy/pixi/'+types.sha256+'.d.ts') throw Error('Invalid legacy declaration artifact.');
  }
  for (const dep of value.packages) {
    if (!record(dep) || !['npm','module','classic','catalog'].includes(String(dep.kind))) throw Error('Unknown dependency kind.');
    if (dep.kind === 'classic' && value.mode === 'classic') {
      if (typeof dep.url !== 'string') throw Error('Missing legacy script URL.');
      continue;
    }
    if (dep.kind !== 'catalog') httpsUrl(dep.url);
    if (dep.kind === 'classic') continue;
    if (value.mode !== 'module' || typeof dep.name !== 'string' || !/^(?:@[\w.-]+\/)?[a-z\d][\w.-]*$/i.test(dep.name) || names.has(dep.name))
      throw Error('Choose a unique bare import name.');
    names.add(dep.name);
    if(dep.kind==='npm'&&dep.typesUrl!==undefined&&new URL(httpsUrl(dep.typesUrl)).origin!=='https://esm.sh')throw Error('Unrecognized npm declarations origin.');
    if (dep.kind === 'npm' && (typeof dep.version !== 'string' || !/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(dep.version) ||
        dep.url !== 'https://esm.sh/'+dep.name+'@'+dep.version+'?target=es2022&external=pixi.js')) throw Error('Use an exact npm version.');
    if (dep.kind === 'catalog' && (typeof dep.url !== 'string' || !/^\/packs\/[a-z\d./_-]+$/i.test(dep.url) ||
        dep.url.includes('..') || typeof dep.digest !== 'string' || !/^[a-f0-9]{64}$/.test(dep.digest) ||
        typeof dep.typesUrl !== 'string' || !/^\/packs\/[a-z\d./_-]+$/i.test(dep.typesUrl) || dep.typesUrl.includes('..') ||
        typeof dep.typesDigest !== 'string' || !/^[a-f0-9]{64}$/.test(dep.typesDigest))) throw Error('Invalid catalog lock.');
    if(dep.kind==='catalog'&&(typeof dep.version!=='string'||!dep.version||dep.requiresPixi!==undefined&&dep.requiresPixi!==runtime.version))throw Error('Incompatible catalog pin for this Pixi runtime.');
  }
  return value as unknown as ProjectDocument;
}
