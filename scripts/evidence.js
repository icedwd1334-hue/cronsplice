'use strict';
const assert=require('node:assert/strict');
const h=require('../src/history');
const collector=require('../examples/history/opentelemetry-collector-contrib.json');
const shared=require('../examples/history/shared-workflows.json');
const updates=require('../examples/history/semantic-conventions.json');

function verify() {
  const groups=Object.values(require('../examples/history/overview.json'));
  const waits=groups.flatMap(g=>Object.entries(g.wait).flatMap(([s,n])=>Array(n).fill(+s))).sort((a,b)=>a-b);
  const overview={repositories:groups.length,jobs:waits.length,median:(waits[Math.floor((waits.length-1)/2)]+waits[Math.floor(waits.length/2)])/2,
    p95:waits[Math.ceil(.95*waits.length)-1],max:waits.at(-1),total:waits.reduce((a,b)=>a+b,0),
    failures:groups.reduce((n,g)=>n+(g.outcomes.failure?.[0]??0),0),
    failedSeconds:groups.reduce((n,g)=>n+(g.outcomes.failure?.[1]??0),0)};
  assert.deepEqual(overview,{repositories:73,jobs:5050,median:6,p95:16,max:37855,total:769534,failures:153,failedSeconds:35635});
  const oracle=h.analyze(collector).pools[0], o=oracle.observed, m=oracle.model;
  assert.deepEqual([o.jobs,o.wait.p50,o.wait.p95,o.wait.max,o.peak,o.runners],[96,4554,34503,37855,1,1]);
  assert.deepEqual([m.testJobs,m.observed.wait.total,m.base.total,m.moved.total,m.extra.total,m.work],[32,144890,129377,129377,59715,18291]);
  const sensitivity=[1,2,4].map(slots=>{
    const r=h.analyze(shared,{slots}).pools[0];
    const {testJobs,base,moved}=r.model;
    assert.equal(r.observed.peak,4);
    return [slots,testJobs,base.total,moved.total,base.max,moved.max];
  });
  assert.deepEqual(sensitivity,[[1,310,3338,1349,497,645],[2,310,203,158,15,9],[4,310,0,0,0,0]]);
  const optimized=[1,2,4].map(slots=>{
    const r=require('../src/optimizer').optimize(shared,{slots});
    return [slots,r.base.total,r.moved.total,r.moved.max,r.better,r.worse,r.extra.total];
  });
  assert.deepEqual(optimized,[[1,3338,635,55,19,0,203],[2,203,158,9,6,0,19],[4,0,0,0,0,0,0]]);
  const {observed,backoff:b}=h.analyze(updates);
  assert.deepEqual([observed.jobs,observed.failed,observed.failedSeconds,b.skipped,b.seconds,b.successes],[144,72,594,23,181,0]);
  assert.ok(b.jobs.every(x=>x.name==='update-spec-repo-links'));
  const cli=h.cliReplay(require('../examples/history/cli-runs.json'));
  assert.deepEqual(cli,{runs:24,original:0,shifted:0});
  const jobs=require('../examples/history/cli-jobs.json');
  const snapshot=require('../examples/github/snapshots.json').find(x=>x.repo===jobs.repository);
  assert.ok(jobs.jobs.every(j=>j[10]===snapshot.commit));
  const plan=require('../src/workflows').audit(snapshot,{date:'2026-12-01',days:27});
  const cliJobs=h.analyze(jobs).observed;
  assert.deepEqual([cliJobs.runs,cliJobs.jobs,cliJobs.wait.p50,cliJobs.wait.p95,cliJobs.wait.max],[32,35,7,9,12]);
  const paired=[1,2].map(slots=>{
    const p=h.replayPlan(jobs,plan,slots).pools[0];
    return [slots,p.affected,p.jobs,p.before.total,p.after.total];
  });
  assert.deepEqual(paired,[[1,3,32,191,191],[2,3,32,0,0]]);
  const early=new Set([...new Set(collector.jobs.map(j=>j[1]))].slice(0,3));
  const part=first=>({...collector,jobs:collector.jobs.filter(j=>early.has(j[1])===first)});
  const c=h.compare(part(true),part(false)).find(x=>x.pool===oracle.pool);
  assert.deepEqual([c.before.wait.p95,c.after.wait.p95],[8280,35869]);
  return {overview,oracle:{observedP95:o.wait.p95,firstThreeP95:c.before.wait.p95,lastThreeP95:c.after.wait.p95,
    heldOutWait:m.observed.wait.total,baseline:m.base.total,staggered:m.moved.total,extraSlot:m.extra.total},
    optimizer:{columns:['slots','baseline','staggered','maxAfter','shorter','longer','extraSlot'],optimized},
    shared:{columns:['slots','testJobs','baseline','staggered','maxBefore','maxAfter'],sensitivity},
    updates:{failureSeconds:observed.failedSeconds,skipped:b.skipped,skippedSeconds:b.seconds,missedSuccesses:b.successes},
    cliJobs:{jobs:cliJobs.jobs,p95:cliJobs.wait.p95,paired},cli};
}
if (require.main===module) console.log(JSON.stringify(verify(),null,2));
module.exports=verify;
