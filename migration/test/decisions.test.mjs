import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import starters from '../legacy-starters.json' with {type:'json'};
import releases from '../legacy-releases.json' with {type:'json'};
import {decide,lookup,planMigration} from '../src/decisions.mjs';
import {classicDocument,digest,runtimeAudit} from '../src/source.mjs';

const time='2021-08-01 00:00:00';
const source='console.log(PIXI.VERSION)';
const base={id:7,source,utf8Digest:digest(source),isPublic:1,autoUpdate:1,pixiVersion:'master',createdAt:time,updatedAt:time};
const links={scripts:new Map(),joins:new Map()};

test('only exact e is unconditional; preserve customized or unlisted starters',()=>{
  assert.equal(decide({...base,pixiVersion:'e',author:'test'},[{}]).action,'skip');
  assert.equal(decide({...base,pixiVersion:'E'}).action,'import');
  for(const utf8Digest of Object.keys(starters)){
    const row={...base,utf8Digest};
    assert.equal(decide(row).reason,'unchanged-starter');
    for(const change of [{author:'A'},{name:'N'},{description:'D'},{isPublic:0},{autoUpdate:0},{isFeatured:1},
        {isOfficial:1},{lockVersion:1},{starCount:1},{versionsCount:2},{updatedAt:'2021-08-02 00:00:00'}]){
      assert.equal(decide({...row,...change}).action,'import');
    }
    assert.equal(decide(row,[{}]).action,'import');
    assert.equal(decide(row,[],[{}]).action,'import');
  }
});

test('malformed selectors alone do not authorize skipping a modified starter',()=>{
  const row={...base,utf8Digest:Object.keys(starters)[0],pixiVersion:'invalid',name:'keep'};
  assert.equal(decide(row,[],[],digest('unreviewed')).action,'import');
});

test('aliases follow edit dates and API constraints and expose the concrete version to the editor',()=>{
  for(const version of Object.keys(releases)){
    assert.ok(runtimeAudit('v'+version).artifact.url.includes('@'+version+'/'));
  }
  for(const pixiVersion of ['master','Master','release']){
    const row={...base,pixiVersion};
    const d=decide(row);
    assert.match(d.target,/^6\./);
    assert(Date.parse(releases[d.target])<=Date.parse(time+'Z'));
    assert.equal(classicDocument(row,[],d).runtime.selector,d.target);
    for(const [text,major] of [['PIXI.loader.add()',4],['app.loader.add()',6],['document.body.append(app.view)',7],
        ['await app.init({});',8],['PIXI.Assets.load(a);app.view',7]]){
      const entry=decide({...row,source:text,updatedAt:'2026-01-01 00:00:00'});
      assert.equal(+entry.target[0],major);
    }
    assert.match(decide({...row,updatedAt:'2018-02-01 00:00:00'}).target,/^4\./);
    assert.equal(decide({...row,updatedAt:'2026-12-01 00:00:00'}).target,'8.23.0');
  }
});

test('reuse unchanged decisions across restores, invalidating only edited rows',async t=>{
  const root=await mkdtemp(join(tmpdir(),'pixi-decisions-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const cache=join(root,'cache.json');
  const batch=[base,{...base,id:8,pixiVersion:'e'}];
  const db={execute:async(_sql,[after])=>[batch.filter(r=>r.id>after)]};
  async function run(id){
    const dir=join(root,id);await mkdir(dir);
    const result=await planMigration(db,links,dir,cache);
    assert.equal(result.stats.sha256,digest(await readFile(cache)));
    return result;
  }
  const a=await run('a'),b=await run('b');
  assert.equal(a.stats.reused,0);assert.equal(b.stats.reused,2);
  assert.equal(a.stats.sha256,b.stats.sha256);
  assert.equal(b.stats.skipped,1);
  batch[1].pixiVersion='Master';
  const c=await run('c');
  assert.equal(c.rows[8].selector,'Master');
  assert.equal(c.rows[8].target,c.rows[7].target);
  assert.equal(c.stats.aliases.master[c.rows[8].target],2);
  assert.equal(c.stats.skipped,0);assert.equal(c.stats.reused,1);
  assert.notEqual(lookup(base,{...links,scripts:new Map([[7,[{id:1,url:'test'}]]])},c.rows[7]),c.rows[7]);
  assert.notEqual(lookup({...base,source:'',utf8Digest:digest('')},links,c.rows[7]),c.rows[7]);
});
