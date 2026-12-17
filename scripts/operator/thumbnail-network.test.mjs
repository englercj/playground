import assert from 'node:assert/strict';
import test from 'node:test';
import {allowRequest,destination,startProxy} from './thumbnail-network.mjs';
import {connect} from 'node:net';
import {once} from 'node:events';

test('only read requests to HTTPS resources on the default port',()=>{
    for(const method of ['GET','HEAD','OPTIONS'])assert(allowRequest(method,new URL('https://cdn.example/a.png')));
    for(const method of ['POST','DELETE','PUT'])assert(!allowRequest(method,new URL('https://cdn.example')));
    for(const url of ['http://example.com','https://a:b@example.com','https://example.com:8000','ws://example.com']){
        assert(!allowRequest('GET',new URL(url)));
    }
});

test('pin a public address and fail closed on mixed, local or reserved results',async()=>{
    const publicIP='93.184.216.34';
    let calls=0;
    assert.equal(await destination('example.com:443',async host=>{
        assert.equal(host,'example.com.');
        calls++;
        return [publicIP];
    }),publicIP);
    assert.equal(calls,1);
    for(const ip of ['0.0.0.0','10.0.0.2','100.64.0.1','127.0.0.1','169.254.169.254','172.16.0.1',
        '192.168.8.3','192.0.2.1','198.18.0.1','224.1.2.3','255.255.255.255','168.63.129.16']){
        assert.equal(await destination(ip+':443'),undefined);
        assert.equal(await destination('example.net:443',async()=>[publicIP,ip]),undefined);
    }
    for(const authority of ['[::1]:443','[::ffff:127.0.0.1]:443','example.com:80','test.local:443','localhost:443','host:443']){
        assert.equal(await destination(authority,()=>assert.fail('unexpected lookup')),undefined);
    }
});

test('local tunnel rejects loopback and non-TLS destinations',async t=>{
    const proxy=await startProxy();
    t.after(()=>proxy.close());
    for(const authority of ['127.0.0.1:443','example.com:80']){
        const client=connect(Number(new URL(proxy.url).port),'127.0.0.1');
        client.on('data',()=>assert.fail('unexpected tunnel'));
        client.write('CONNECT '+authority+' HTTP/1.1\r\nHost: '+authority+'\r\n\r\n');
        await once(client,'close');
    }
});
