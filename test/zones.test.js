'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const kube=require('../src/kube');
const f=require('../src/workflows');
const read=require('../bin/workflows').readWorkflows;
const schedule=(cron,zone)=>({name:'a.yml',text:'on: {schedule: [{cron: "'+cron+'", timezone: '+zone+'}]}'});
const opts={date:'2026-06-01',days:1};
const resource=(expr,policy='Allow',extra='')=>({name:'test.yaml',text:'apiVersion: batch/v1\nkind: CronJob\nmetadata: {name: task}\nspec:\n  concurrencyPolicy: '+policy+'\n  schedule: "'+expr+'"\n'+extra});

test('IANA dates cross midnight, with fractional offsets and exact replay',()=>{
  const s=f.extract([schedule('30 5 * * MON','Asia/Kolkata'),{...schedule('0 0 * * *','UTC'),name:'b.yml'}]);
  const r=f.audit(s,opts);
  assert.equal(r.collisions[0].minute,0);
  assert.equal(r.nextOver,0);
  const utc=f.audit(f.extract([schedule('0 20 * * SUN','America/New_York')]),opts);
  assert.equal(utc.total,1);
  assert.equal(utc.hours[0],1);
});
test('spring gap advances for Actions, skips for CronJob. Fold counts both and pins',()=>{
  const spring={date:'2026-03-08',days:1};
  const a=f.audit(f.extract([schedule('30 2 * * *','America/New_York')]),spring);
  assert.equal(a.hours[7],1);
  assert.match(a.rows[0].locked,/offset/);
  const k=kube.audit(kube.extract([resource('30 2 * * *')],{zone:'America/New_York'}),spring);
  assert.equal(k.total,0);
  const fall=f.audit(f.extract([schedule('30 1 * * *','America/New_York')]),{date:'2026-11-01',days:1});
  assert.equal(fall.total,2);
  assert.equal(fall.hours[5]+fall.hours[6],2);
});
test('proposed UTC hour changes when a local minute crosses a half-hour offset',()=>{
  const pinned={...schedule('59 0 * * *','UTC'),name:'b.yml'};
  pinned.text+=' # do not edit';
  const s=f.extract([schedule('29 6 * * *','Asia/Kolkata'),pinned]);
  const r=f.audit(s,opts);
  assert.equal(r.hours[0],2);
  assert.equal(r.proposedHours[0],1);
  assert.equal(r.proposedHours[1],1);
});
test('four zoned resources, one suspended, conservative patch round trip',()=>{
  const files=read('examples/kubernetes'), s=kube.extract(files),r=kube.audit(s,opts);
  assert.equal(r.suspended.length,1);
  assert.deepEqual([r.total,r.peak,r.over,r.nextOver],[99,4,1,0]);
  assert.equal(r.rows[2].overlaps,48);
  const d=kube.patch(files,s,r);
  assert.match(d,/a\/mixed.yaml/);
  assert.doesNotMatch(d,/^[+-]  timeZone/m);
});
test('overlap estimates, assumed zone, ignored workloads and macro locks',()=>{
  for (const [policy,n] of [['Allow',24],['Forbid',12],['Replace',24]]) {
    const s=kube.extract([resource('@hourly',policy)],{duration:70});
    const row=kube.audit(s,opts).rows[0];
    assert.equal(row.overlaps,n);
    assert.ok(row.locked && row.assumed);
  }
  for (const yaml of [resource('0 * * * 7'),resource('0 * * * *','Other'),resource('0 1 * * *','Allow','  timeZone: Mars/Orbit')])
    assert.throws(()=>kube.extract([yaml]));
  assert.throws(()=>kube.extract([{name:'a.yaml',text:'kind: List'}]));
  assert.equal(kube.extract([{name:'a.yaml',text:'kind: Deployment'}]).rules.length,0);
});
test('PR check emits Markdown plus HTML even on regression',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cronsplice-review-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const summary=path.join(dir,'summary.md');
  const base=path.join(dir,'base');
  fs.mkdirSync(base);
  for (const name of ['a.yml','b.yml']) fs.writeFileSync(path.join(dir,name),schedule('0 1 * * *','UTC').text);
  const r=spawnSync(process.execPath,['bin/cronsplice.js','workflows',dir,'--days','1','--baseline',base,'--summary','--html'],
    {encoding:'utf8',env:{...process.env,GITHUB_STEP_SUMMARY:summary}});
  assert.equal(r.status,1,r.stderr);
  assert.match(r.stdout,/Current calendar/);
  assert.match(fs.readFileSync(summary,'utf8'),/1 new or worse/);
});
