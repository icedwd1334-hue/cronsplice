'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {optimize,report}=require('../src/optimizer');
const {bindWorkflows}=require('../bin/optimize');
const sample=require('../examples/history/shared-workflows.json');

const files=['a','b'].map(name=>({name:name+'.yml',text:"on:\n  schedule:\n    - cron: '15 * * * *'\n"}));
const jobs=Array.from({length:12},(_,i)=>{
  const t=1700000000+Math.floor(i/2)*3600;
  return [String(100+i),String(200+i),'.github/workflows/'+files[i%2].name,'linux',t,t+3,t+33,'success','R'];
});
const data={repository:'team/repo',jobs};

test('the new training search reduces wait without slowing a job in the featured scenario',()=>{
  const r=optimize(sample);
  assert.deepEqual([r.trainRuns,r.testRuns,r.testJobs,r.observed,r.checked],[378,190,310,2199,120]);
  assert.deepEqual(r.shifts,{'Monitor pull request dashboard':2,'Central instruction audit':-5});
  assert.deepEqual([r.percent,r.saved,r.moved.p95,r.unchanged],[81,2703,15,291]);
  assert.equal(r.changes.reduce((n,c)=>n+c.saved,0),r.saved);
  assert.match(report(r),/635 s/);
});
test('holdout durations never select offsets and negative results remain visible',()=>{
  const different=structuredClone(data);
  // In later runs the second job arrives first, so delaying the first job no longer helps.
  for (let i=8;i<12;i+=2) {
    for (const k of [4,5,6]) different.jobs[i+1][k]+=60;
  }
  const a=optimize(data),b=optimize(different);
  assert.deepEqual(a.shifts,b.shifts);
  assert.ok(b.saved<0 && b.worse===2 && b.warning);
  assert.equal(b.decision,'Keep current timing');
  assert.throws(()=>bindWorkflows(different,files).patch(b),/withheld/);
});
test('pins, zero flex, constrained edits and no-queue cases are honored',()=>{
  assert.equal(optimize(data,{locked:[jobs[0][2]]}).shifts[jobs[0][2]],undefined);
  assert.deepEqual(optimize(data,{flex:0}).shifts,{});
  assert.equal(optimize(data,{slots:2}).percent,0);
  const one=optimize(sample,{edits:1});
  assert.deepEqual([one.worse,one.moved.total],[1,3100]);
  assert.throws(()=>optimize(data,{slots:0}));
  assert.throws(()=>optimize(data,{pool:'absent'}));
  assert.throws(()=>optimize({...data,jobs:jobs.slice(0,2)}),/three/);
});
test('only unambiguous literal workflow paths produce a reviewed calendar patch',()=>{
  const binding=bindWorkflows(data,files);
  const r=optimize(data,{allow:binding.allow,protect:true});
  const patch=binding.patch(r);
  assert.match(patch,/^\+    - cron: '16 \* \* \* \*'/m);
  assert.doesNotMatch(patch,/b\.yml/);
  assert.equal(binding.allow(jobs[0][2],-16),false);
  for (const suffix of ["    - cron: '30 * * * *'\n","# github.event.schedule\n","# GITHUB_EVENT_PATH\n","      timezone: Asia/Tokyo\n"]) {
    const restricted=bindWorkflows(data,[{...files[0],text:files[0].text+suffix},files[1]]);
    assert.equal(restricted.allow(jobs[0][2],1),false);
  }
  const dual=structuredClone(data);
  dual.jobs[0][3]='arm64';
  assert.equal(bindWorkflows(dual,files).allow(jobs[0][2],1),false);
  const occupied=bindWorkflows(data,[...files,{name:'c.yml',text:files[0].text.replace('15','16')}]);
  assert.throws(()=>occupied.patch(r),/one start/);
});
test('large searches stop between rounds and Markdown escapes workflow content',()=>{
  const large={...data,jobs:Array.from({length:1200},(_,i)=>[String(i+1),String(i+1),'w'+i,'label',50,51,62,'success'])};
  assert.equal(optimize(large,{flex:30}).bounded,true);
  const r=optimize(data);
  r.shifts={'<b>|x\n# next':2};
  assert.doesNotMatch(report(r),/<b>|\n# next/);
});
