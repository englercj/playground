import pg from 'pg';
import {pathToFileURL} from 'node:url';
import {starterDocument} from '@pixi-playground/shared';
import {dbBytes,digest} from './accounting.js';
import {account} from './mutations.js';
import {publishChange,publishFeed} from './publication.js';
import {deployedStore,required,type Store} from './storage.js';

const fixtures=[
  {slug:'SyntheticOwnerV2',visibility:'public',title:'Synthetic · other owner',owned:true},
  {slug:'SyntheticUnlistedV2',visibility:'unlisted',title:'Synthetic · unlisted',owned:true},
  {slug:'ClaimMeV2',visibility:'public',title:'Synthetic · unclaimed',owned:false}
];
export function assertStagingDatabase(connectionString:string,branch:string) {
  const url=new URL(connectionString);
  if (branch!=='br-silent-shadow-bdllvhiu' || url.username!=='pixi_app' ||
    url.pathname!=='/neondb' || url.searchParams.getAll('sslmode').join()!=='verify-full' ||
    [...url.searchParams.keys()].some(k=>!['sslmode','channel_binding'].includes(k)) ||
    !/^ep-broad-wildflower-bderrqs9(?:-pooler)?\.c-8\.us-east-2\.aws\.neon\.tech$/.test(url.hostname))
    throw Error('Expected the verified staging compute and staging runtime role');
}
export async function seedFixtures(pool:pg.Pool,store:Store,origin:string) {
  const db=await pool.connect();
  try {
    await db.query('BEGIN');
    const owner=await account(db,{subject:'fixture:other-owner-v2',displayName:'Fixture creator'});
    for (const [i,f] of fixtures.entries()) {
      const doc=starterDocument();
      if (!f.owned) {
        const sha256='8cb8905b9756ca9c8f1da97afcac8d3775cb986162cfa2a430f9ab4ad638ec05';
        const url='https://d157l7jdn8e5sf.cloudfront.net/v7.4.3/pixi.js';
        Object.assign(doc,{mode:'classic',entry:'demo.js',files:{'demo.js':[
          'const app = new PIXI.Application({width: 320, height: 180, backgroundColor: 0x161428});',
          'document.body.appendChild(app.view);',
          'const shape = new PIXI.Graphics().beginFill(0xff72a9).drawCircle(160, 90, 48).endFill();',
          'app.stage.addChild(shape); app.renderer.render(app.stage);',
          "app.view.dataset.fixture = 'legacy-v7-canvas';"
        ].join('\n')},runtime:{kind:'classic',selector:'v7.4.3',url:null,resolvedFrom:url,
          artifact:{sha256,url:'https://cdn.jsdelivr.net/npm/pixi.js@7.4.3/dist/pixi.js'}},directories:[]});
      }
      const {rows:[row]}=await db.query(`INSERT INTO playground(slug,title,owner_id,document,visibility,db_bytes)
        VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT(slug) DO NOTHING RETURNING id`,
        [f.slug,f.title,f.owned?owner.id:null,doc,f.visibility,dbBytes(doc,f.title,null,[])]);
      if (!f.owned && row) await db.query('INSERT INTO legacy_import(mysql_id,playground_id,raw_digest,source_digest) VALUES ($1,$2,$3,$3)',
        [-1-i,row.id,digest(doc.files['demo.js'])]);
      if (!row) {
        const {rows:[existing]}=await db.query(`SELECT p.owner_id,l.mysql_id,p.deleted_at FROM playground p
          LEFT JOIN legacy_import l ON l.playground_id=p.id WHERE p.slug=$1`,[f.slug]);
        if (!existing || existing.deleted_at || (f.owned?existing.owner_id!==owner.id:Number(existing.mysql_id)!==-1-i))
          throw new Error('Staging fixture slug already belongs to another record: '+f.slug);
      }
    }
    await db.query('COMMIT');
  } catch(error) {await db.query('ROLLBACK');throw error;}
  finally {db.release();}
  for (const fixture of fixtures) {
    const result=await publishChange(pool,store,origin,fixture.slug,false);
    if (!result.published) throw new Error('Fixture snapshot publication failed');
  }
  const feed=await publishFeed(pool,store,origin);
  if (!feed.published) throw new Error('Fixture feed publication failed');
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const origin=required('APP_ORIGIN'),url=required('RUNTIME_DATABASE_URL');
  if (origin!=='https://staging.pixiplayground.com') throw Error('Expected staging application origin');
  assertStagingDatabase(url,required('NEON_BRANCH_ID'));
  const pool=new pg.Pool({connectionString:url});
  try {
    const {rows:[role]}=await pool.query('SELECT current_user AS name');
    if (role.name!=='pixi_app') throw Error('Expected staging runtime role');
    await seedFixtures(pool,deployedStore(),origin);
    console.log('Published synthetic fixtures: '+fixtures.map(f=>f.slug).join(', '));
  } finally {await pool.end();}
}
