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
export async function seedFixtures(pool:pg.Pool,store:Store,origin:string) {
  const db=await pool.connect();
  try {
    await db.query('BEGIN');
    const owner=await account(db,{subject:'fixture:other-owner-v2',displayName:'Fixture creator'});
    for (const [i,f] of fixtures.entries()) {
      const doc=starterDocument();
      if (!f.owned) Object.assign(doc,{mode:'classic',entry:'demo.js',files:{'demo.js':'console.log("Synthetic classic sketch");'},
        runtime:{kind:'classic',selector:'v7.4.3',url:'https://cdn.jsdelivr.net/npm/pixi.js@7.4.3/dist/pixi.min.js'},directories:[]});
      const {rows:[row]}=await db.query(`INSERT INTO playground(slug,title,owner_id,document,visibility,db_bytes)
        VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT(slug) DO NOTHING RETURNING id`,
        [f.slug,f.title,f.owned?owner.id:null,doc,f.visibility,dbBytes(doc,f.title,null,[])]);
      if (!f.owned && row) await db.query('INSERT INTO legacy_import(mysql_id,playground_id,raw_digest,source_digest) VALUES ($1,$2,$3,$3)',
        [-1-i,row.id,digest(doc.files['demo.js'])]);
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
  if (origin!=='https://staging.pixiplayground.com' || required('NEON_BRANCH_ID')!=='br-silent-shadow-bdllvhiu' ||
    new URL(url).username!=='pixi_app_staging') throw Error('Expected the staging origin, branch and staging runtime role');
  const pool=new pg.Pool({connectionString:url});
  try {
    const {rows:[role]}=await pool.query('SELECT current_user AS name');
    if (role.name!=='pixi_app_staging') throw Error('Expected staging runtime role');
    await seedFixtures(pool,deployedStore(),origin);
    console.log('Published synthetic fixtures: '+fixtures.map(f=>f.slug).join(', '));
  } finally {await pool.end();}
}
