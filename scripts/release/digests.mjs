import {createHash} from 'node:crypto';
import {readdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';

export async function fileDigests(root, relative='') {
    const output=Object.create(null);
    for (const item of (await readdir(join(root,relative),{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name,'en'))) {
        const file=relative ? relative+'/'+item.name : item.name;
        if (file==='manifest.json') continue;
        if (item.isDirectory()) Object.assign(output,await fileDigests(root,file));
        else if (item.isFile()) output[file]=createHash('sha256').update(await readFile(join(root,file))).digest('hex');
        else throw new Error('Unexpected release entry '+file);
    }
    return output;
}
