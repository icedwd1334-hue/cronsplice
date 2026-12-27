'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const h=require('../src/history');
const {collect}=require('../bin/history');
const report=require('../src/reports');
const data=jobs=>({repository:'a/b',jobs});
const row=(i,status='success',wait=2)=>[String(i),String(i),'w','linux',100*i,100*i+wait,100*i+wait+5,status,'r','build','a'.repeat(40)];

test('reproduce recorded replay results and observed period changes',require('../scripts/evidence'));
test('a proposed YAML edit replays only unambiguous paths and keeps other arrivals',()=>{
  const a=row(1), b=row(1);
  b[0]=b[1]='2';
  a[2]='.github/workflows/build.yml';
  b[2]='.github/workflows/test.yml';
  const plan={nextOver:0,rows:[{file:'build.yml',shift:1},{file:'test.yml',shift:0}]};
  const input=data([a,b]);
  const r=h.replayPlan(input,plan);
  assert.equal(r.pools[0].saved,5);
  assert.equal(r.pools[0].affected,1);
  assert.equal(h.replayPlan(input,plan,2).pools[0].saved,0);
  plan.rows.push({file:'build.yml',shift:0});
  const skipped=h.replayPlan(input,plan);
  assert.equal(skipped.pools.length,0);
  assert.match(skipped.excluded[0],/multiple triggers/);
  assert.throws(()=>h.replayPlan(input,{...plan,nextOver:null}));
});
test('reject duplicate IDs, invalid inputs, bad times and overlapping cohorts',()=>{
  for (const jobs of [[],[row(1),row(1)],[row(1,'failure',-2)]]) assert.throws(()=>h.analyze(data(jobs)));
  const a=data([row(1)]), b=data([row(2,'cancelled',4)]);
  assert.equal(h.compare(a,b)[0].p95Delta,2);
  assert.equal(h.analyze(b).observed.cancelledSeconds,5);
  assert.throws(()=>h.compare(b,a));
  assert.throws(()=>h.compare(a,a));
  assert.throws(()=>h.compare(a,{...b,repository:'a/c'}));
  assert.throws(()=>h.analyze(b,{slots:0}));
  assert.equal(h.analyze(a).pools[0].model,null);
});
test('backoff is prospective, resets on revision changes and reports missed successes',()=>{
  const rows=[row(1,'failure'),row(2,'failure'),row(3),row(4,'failure'),row(5,'failure'),row(6)];
  rows[5][10]='f'.repeat(40);
  const b=h.analyze(data(rows)).backoff;
  assert.equal(b.skipped,1);
  assert.equal(b.successes,1);
  rows[1][6]=305;
  assert.equal(h.analyze(data(rows)).backoff.skipped,0);
});
test('reports escape workflow, job names and runner labels in exported HTML',()=>{
  const a=row(1);
  a[3]='<script>bad()</script>';
  const doc=report.historyHTML(h.analyze(data([a])));
  assert.doesNotMatch(doc,/<script>/i);
  assert.match(doc,/&lt;script&gt;/);
  assert.match(doc,/Content-Security-Policy/);
});
test('observed timeline preserves the longest wait when reducing large samples',()=>{
  const r=h.analyze(data(Array.from({length:361},(_,i)=>row(i+1,i===252?'failure':'success',i===252?130:2))));
  const pool=r.pools[0];
  assert.equal(pool.timeline.length,120);
  assert.equal(pool.timeline.find(p=>p.wait===130).job,'253');
  assert.equal(pool.review.length,1);
  assert.match(report.historyHTML(r),/actions\/runs\/253\/job\/253/);
});
test('collector uses scheduled runs, handles pages and discards unusable job records',async()=>{
  const calls=[];
  const mock=async url=>{
    calls.push(url);
    const job={runner_name:'private-runner',labels:['b','a'],created_at:'2026-10-01T00:00:00Z',
      started_at:'2026-10-01T00:00:05Z',completed_at:'2026-10-01T00:00:15Z',conclusion:'success',name:'build'};
    const payload=calls.length===1?{workflow_runs:[{id:1,event:'push'},{id:2,name:'build',event:'schedule'}]}:
      {total_count:103,jobs:calls.length===2?Array.from({length:100},(_,i)=>({...job,id:i+1})):
        [{...job,id:101},{...job,id:102,runner_name:null},{...job,id:103,completed_at:null}]};
    return {ok:true,json:async()=>payload};
  };
  const r=await collect('a/b',{workflow:'ci.yml'},mock);
  assert.match(calls[0],/workflows\/ci.yml\/runs\?event=schedule/);
  assert.match(calls[2],/page=2$/);
  assert.deepEqual(r.skipped,{notAssigned:1,invalid:1});
  assert.equal(r.jobs.length,101);
  assert.equal(r.jobs[0][3],'a,b');
  assert.ok(!JSON.stringify(r).includes('private-runner'));
  await assert.rejects(collect('a/b',{},async()=>({ok:false,status:403})),/403/);
  await assert.rejects(collect('../b',{},mock));
});
