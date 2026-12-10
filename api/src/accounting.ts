import { createHash } from 'node:crypto';
import type { ProjectDocument } from '@pixi-playground/shared';

export const limits = {projects:200, bytes:50*1024**2, files:64, sourceBytes:512*1024, uploadBytes:5*1024**2, savesPerHour:60};
export type Limits = typeof limits;
export function digest(data: string | Uint8Array) { return createHash('sha256').update(data).digest('hex'); }
export function dbBytes(document: ProjectDocument, title: string|null, description: string|null, tags: string[]) {
  const { files, ...metadata } = document;
  let total = Buffer.byteLength(JSON.stringify(metadata));
  const bodies = new Set<string>();
  for (const [path,body] of Object.entries(files)) {
    total += Buffer.byteLength(path);
    const hash = digest(body);
    if (!bodies.has(hash)) total += Buffer.byteLength(body);
    bodies.add(hash);
  }
  return total + [title ?? '',description ?? '',...tags].reduce((sum,value)=>sum+Buffer.byteLength(value),0);
}
export function sourceBytes(document: ProjectDocument) {
  return Object.values(document.files).reduce((n,s)=>n+Buffer.byteLength(s),0);
}
export class HttpError extends Error {
  constructor(readonly status:number, readonly code:string, message:string, readonly retryAfter?:number) { super(message); }
}
export function invalid(message:string):never { throw new HttpError(422,'invalid',message); }
export function missing():never { throw new HttpError(404,'missing','Playground unavailable'); }
export function forbidden():never { throw new HttpError(403,'forbidden','Only the owner can do that'); }
