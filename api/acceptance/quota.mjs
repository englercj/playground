import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {dbBytes} from '../dist/accounting.js';
import {accountUsage} from '../dist/queries.js';
import {starterDocument} from '@pixi-playground/shared';

// Both fixtures use unlisted, run-specific rows in the signed-in tester's staging library.
// Use real source and the production accounting function so the byte limit is measured against actual stored documents.
export async function quotaChecks(pool,api,record) {
  const {data:initial}=await api('GET','/me/playgrounds');
  assert.equal(initial.limits.projects,200);assert.equal(initial.limits.bytes,50*1024**2);
  const owner=initial.account.id,id=randomUUID(), prefix='Acceptance-'+id+'-';
  const db=await pool.connect();
  const created=[],fixtureIds=[];
  record.fixtureNamespace=prefix;
  try {
    await db.query('BEGIN');
    await db.query('SELECT id FROM account WHERE id=$1 FOR UPDATE',[owner]);
    const usage=await accountUsage(db,owner);
    const slots=initial.limits.projects-usage.projects-1;
    if(slots<=0)throw Error('Staging tester needs two free project slots for boundary fixture');
    const starter=starterDocument(),createBytes=dbBytes(starter,'Untitled playground','',[]);
    let bytes=initial.limits.bytes-usage.dbBytes-usage.uploadBytes-createBytes;
    const title='Synthetic quota acceptance '+id;
    for(let i=0;i<slots;i++){
      const doc=starterDocument();doc.files={[doc.entry]:''};
      const base=dbBytes(doc,title,'',[]), allocation=Math.floor(bytes/(slots-i));
      if(allocation<base || allocation-base>initial.limits.sourceBytes)throw Error('Current staging usage prevents building exact boundary with these free slots');
      // Spaces are valid JS and deliberately compressible at rest.
      doc.files[doc.entry]=' '.repeat(allocation-base);
      const size=dbBytes(doc,title,'',[]);
      bytes-=size;
      const {rows:[fixture]}=await db.query("INSERT INTO playground(owner_id,slug,title,description,document,visibility,db_bytes) VALUES ($1,$2,$3,'',$4,'unlisted',$5) RETURNING id",[owner,prefix+i,title,doc,size]);
      fixtureIds.push(fixture.id);
    }
    assert.equal(bytes,0);
    await db.query('COMMIT');
    const near=(await api('GET','/me/playgrounds')).data;
    assert.equal(near.total,199);assert.equal(near.returned,199);
    // A too-large create still has one free slot, isolating the storage gate from the project gate.
    const excess=structuredClone(starter);excess.files[excess.entry]+=' ';
    assert.equal((await api('POST','/playgrounds',{document:excess,visibility:'unlisted'})).code,'storage');
    const result=await Promise.all([0,1].map(()=>api('POST','/playgrounds',{document:starter,visibility:'unlisted'})));
    for(const reply of result)if(reply.ok)created.push(reply.data.slug);
    assert.equal(created.length,1);assert.equal(result.filter(r=>r.status===429).length,1);
    const full=(await api('GET','/me/playgrounds')).data;
    assert.equal(full.total,200);assert.equal(full.returned,200);assert.equal(full.usage.dbBytes+full.usage.uploadBytes,initial.limits.bytes);
    // At exactly 200, a copy costing fewer bytes than the remaining allowance after shrinking must fail on slots.
    const smaller=structuredClone(starter);smaller.files={[smaller.entry]:''};
    assert.equal((await api('PUT','/playgrounds/'+created[0],{document:smaller})).ok,true);
    assert.equal((await api('POST','/playgrounds',{document:smaller,visibility:'unlisted'})).code,'projects');
    Object.assign(record,{status:'pass',slots:full.total,bytes:full.usage.dbBytes+full.usage.uploadBytes,
      competingCreates:result.map(r=>r.ok?201:r.status),libraryCount:full.returned});
  } finally {
    await db.query('ROLLBACK').catch(()=>{});
    try {
      for(const slug of created)assert.equal((await api('DELETE','/playgrounds/'+slug)).ok,true);
    } finally {
      try {
        // Delete only private synthetic rows inserted by this run. These one-use SQL fixtures were never published.
        await db.query("DELETE FROM playground WHERE owner_id=$1 AND starts_with(slug,$2) AND visibility='unlisted' AND title=$3 AND id=ANY($4::uuid[])",
          [owner,prefix,'Synthetic quota acceptance '+id,fixtureIds]);
      } finally {db.release();}
    }
  }
}

export async function rateCheck(pool,api,record) {
  const library=(await api('GET','/me/playgrounds')).data;
  const owner=library.account.id, limit=library.limits.savesPerHour;
  assert.equal(limit,60);
  const doc=starterDocument();
  const project=await api('POST','/playgrounds',{title:'Synthetic save rate fixture',document:doc,visibility:'unlisted'});
  assert.equal(project.ok,true);
  const path='/playgrounds/'+project.data.slug;
  const db=await pool.connect();
  let at;
  try {
    await db.query('BEGIN');
    await db.query('SELECT id FROM account WHERE id=$1 FOR UPDATE',[owner]);
    const {rows:[count]}=await db.query("SELECT count(*)::int AS n FROM cloud_save WHERE account_id=$1 AND saved_at>now()-interval '1 hour'",[owner]);
    if(count.n>=limit)throw Error('Attended tester already at staging save limit');
    const {rows:[time]}=await db.query("SELECT (clock_timestamp()-interval '20 minutes')::text AS at");
    const collision=await db.query('SELECT 1 FROM cloud_save WHERE account_id=$1 AND saved_at=$2',[owner,time.at]);
    assert.equal(collision.rowCount,0);
    at=time.at;
    await db.query('INSERT INTO cloud_save(account_id,saved_at) SELECT $1,$2 FROM generate_series(1,$3::int)',[owner,at,limit-count.n-1]);
    await db.query('COMMIT');
    assert.equal((await api('PUT',path,{document:doc})).ok,true);
    const denied=await api('PUT',path,{document:doc});
    assert.equal(denied.status,429);assert.equal(denied.code,'saves');
    Object.assign(record,{status:'pass',limit,firstDenied:61,http:denied.status});
  } finally {
    await db.query('ROLLBACK').catch(()=>{});
    try {if(at)await db.query('DELETE FROM cloud_save WHERE account_id=$1 AND saved_at=$2',[owner,at]);}
    finally {db.release();assert.equal((await api('DELETE',path)).ok,true);}
  }
}
