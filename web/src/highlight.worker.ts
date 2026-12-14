import {tokenize,type ShjLanguage} from '@speed-highlight/core';

// Parse untrusted playground code away from touch input. Send offsets, never HTML.
self.onmessage=async({data}:{data:{source:string;language:ShjLanguage;id:number}})=>{
    const {source,language,id}=data;
    const ranges:[number,number,string][]=[];
    let offset=0;
    await tokenize(source,language,(text,type)=>{
        const end=offset+text.length;
        if(type&&end>offset&&type!=='oper')ranges.push([offset,end,type]);
        offset=end;
    });
    if(offset===source.length)self.postMessage({id,ranges});
};
