import {resolve4} from 'node:dns/promises';
import {createServer} from 'node:http';
import {BlockList,connect,isIPv4} from 'node:net';
import {networkInterfaces} from 'node:os';
import {once} from 'node:events';

// Only tunnel TLS to public IPv4 destinations. Check the actual address used
// for every connection, including redirects. Never resolve a name twice.
const blocked=new BlockList();
for(const range of [
    '0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16',
    '172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.88.99.0/24','192.168.0.0/16',
    '198.18.0.0/15','198.51.100.0/24','203.0.113.0/24','224.0.0.0/3'
]){
    const [network,prefix]=range.split('/');
    blocked.addSubnet(network,Number(prefix));
}
blocked.addAddress('168.63.129.16');
for(const entry of Object.values(networkInterfaces()).flat()){
    if(entry.family==='IPv4')blocked.addAddress(entry.address);
}

export async function destination(authority,resolve=resolve4){
    const host=/^([a-z0-9.-]+):443$/i.exec(authority)?.[1].toLowerCase().replace(/\.$/,'');
    if(!host?.includes('.')||host.includes('..')||/\.(localhost|local|internal|invalid|lan|home|arpa)$/.test(host))return;
    const addresses=isIPv4(host)?[host]:await resolve(host+'.');
    if(addresses.every(ip=>isIPv4(ip)&&!blocked.check(ip)))return addresses[0];
}

export function allowRequest(method,url){
    return ['GET','HEAD','OPTIONS'].includes(method)&&url.protocol==='https:'&&!url.port&&!url.username&&!url.password;
}

// Chrome keeps responsibility for TLS, CORS, redirects and content types.
// A route handler alone would miss redirected requests.
export async function startProxy(){
    const server=createServer((req,res)=>res.writeHead(403).end());
    const sockets=new Set();
    server.maxConnections=128;
    server.on('connection',client=>{
        sockets.add(client);
        client.on('close',()=>sockets.delete(client));
        client.on('error',()=>client.destroy());
        client.setTimeout(20000,()=>client.destroy());
    });
    server.on('connect',async(req,client,head)=>{
        try{
            const host=await destination(req.url);
            if(!host||client.destroyed)return client.destroy();
            const upstream=connect({host,port:443},()=>{
                client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
                if(head.length)upstream.write(head);
                client.pipe(upstream).pipe(client);
            });
            client.on('close',()=>upstream.destroy());
            upstream.on('error',()=>client.destroy());
            upstream.on('close',()=>client.destroy());
            upstream.setTimeout(20000,()=>upstream.destroy());
        }catch{client.destroy();}
    });
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    return {
        url:'http://127.0.0.1:'+server.address().port,
        close(){server.close();for(const socket of sockets)socket.destroy();}
    };
}
