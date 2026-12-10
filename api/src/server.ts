import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import app from './function.js';

createServer(async(input,output)=>{
  try {
    const init:RequestInit & {duplex?:'half'}={method:input.method,headers:Object.entries(input.headers).flatMap(([k,v])=>
      v===undefined?[]:Array.isArray(v)?v.map(s=>[k,s] as [string,string]):[[k,v] as [string,string]])};
    if (input.method!=='GET' && input.method!=='HEAD') {
      init.body=Readable.toWeb(input) as ReadableStream<Uint8Array<ArrayBuffer>>; init.duplex='half';
    }
    const req=new Request(new URL(input.url??'/',process.env.APP_ORIGIN),init);
    const response=await app.fetch(req);
    output.writeHead(response.status,Object.fromEntries(response.headers));
    output.end(Buffer.from(await response.arrayBuffer()));
  } catch {output.writeHead(503,{'cache-control':'no-store'});output.end();}
}).listen(Number(process.env.PORT??3001),'0.0.0.0');
