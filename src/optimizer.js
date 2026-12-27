'use strict';

// Choose offsets on older runs only. The test set never participates in ranking.
function createOptimizer(history) {
  function optimize(data,{pool,slots=1,flex=5,edits=3,locked=[],allow,protect=false}={}) {
    if (![slots,flex,edits].every(Number.isInteger) || slots<1 || slots>64 ||
        flex<0 || flex>30 || edits<1 || edits>8 || !Array.isArray(locked))
      throw Error('Expected 1–64 slots, 0–30 minutes and 1–8 edits');
    const jobs=history.decode(data);
    const counts=new Map();
    for (const j of jobs) counts.set(j.pool,(counts.get(j.pool)||0)+1);
    const pools=[...counts].sort((a,b)=>b[1]-a[1]).map(([key,n])=>({key,n}));
    pool=pool??pools[0].key;
    const rows=jobs.filter(j=>j.pool===pool);
    if (!rows.length) throw Error('Unknown runner label set');
    const runs=[...new Set(rows.map(r=>r.run))];
    if (runs.length<3) throw Error('Select a pool with at least three distinct workflow runs.');
    const cut=Math.floor(runs.length*2/3),trainIds=new Set(runs.slice(0,cut));
    const train=rows.filter(j=>trainIds.has(j.run)),test=rows.filter(j=>!trainIds.has(j.run));
    const names=[...new Set(train.map(j=>j.workflow))].sort();
    const fixed=new Set(locked);
    for (const name of fixed) if (!names.includes(name)) throw Error('Unknown pinned workflow in training data');
    const open=names.filter(name=>!fixed.has(name));
    const shifts=new Map();
    const initial=history.fifo(train,slots,shifts);
    let score=initial,checked=0,bounded=false;
    // Never compare a partial pass. Each round commits at most one new workflow.
    const limit=Math.floor(4000000/(train.length*Math.ceil(slots/8)));
    for (let i=0;i<edits && score.total && flex;i++) {
      const remaining=open.filter(name=>!shifts.has(name));
      if (!remaining.length) break;
      if (checked+remaining.length*flex*2>limit) { bounded=true; break; }
      let best=score,choice=null;
      for (const name of remaining) {
        for (let step=1;step<=flex;step++) for (const offset of [step,-step]) {
          if (allow && !allow(name,offset)) continue;
          shifts.set(name,offset);
          const next=history.fifo(train,slots,shifts);
          checked++;
          if (protect && next.max>initial.max) continue;
          if (next.total<best.total || (choice && next.total===best.total &&
              (next.max<best.max || (next.max===best.max && step<Math.abs(choice[1]))))) {
            choice=[name,offset]; best=next;
          }
        }
        shifts.delete(name);
      }
      if (!choice) break;
      shifts.set(...choice);
      score=best;
    }
    const old=new Map(),now=new Map();
    const base=history.fifo(test,slots,new Map(),old);
    const moved=history.fifo(test,slots,shifts,now);
    const extra=history.fifo(test,slots+1,new Map());
    const changes=test.map(({job,run,workflow,created})=>({
      job,run,workflow,created,before:old.get(job),after:now.get(job),saved:old.get(job)-now.get(job)
    })).sort((a,b)=>Math.abs(b.saved)-Math.abs(a.saved));
    const saved=base.total-moved.total;
    const worse=changes.filter(x=>x.saved<0).length,better=changes.filter(x=>x.saved>0).length;
    const observed=test.reduce((n,x)=>n+x.wait,0);
    const warning=moved.max>base.max;
    const decision=saved<=0?'Keep current timing':warning?'Review longer waits':'Review proposed shifts';
    return {repository:data.repository,pool,pools,slots,flex,edits,protect,locked:[...fixed],names,
      trainRuns:cut,testRuns:runs.length-cut,trainJobs:train.length,testJobs:test.length,
      training:{initial,score},checked,bounded,observed,base,moved,extra,shifts:Object.fromEntries(shifts),
      changes,saved,percent:base.total?+(100*saved/base.total).toFixed(1):0,
      better,worse,unchanged:test.length-better-worse,warning,decision};
  }

  function report(r) {
    const safe=v=>String(v).replace(/[\u0000-\u001f\u007f]/g,' ').replace(/[\\<>\[\]|*_#\x60]/g,'\\$&');
    const lines=['## CronSplice · '+safe(r.repository),'',
      '**'+r.decision+'** · '+safe(r.pool)+' · '+r.slots+' slot(s) · ±'+r.flex+' min',
      '','| Simulated queue | Total wait | P95 | Longest |','| --- | ---: | ---: | ---: |'];
    for (const [name,s] of [['Current',r.base],['Staggered',r.moved],['One extra slot, original timing',r.extra]])
      lines.push('| '+name+' | '+s.total+' s | '+s.p95+' s | '+s.max+' s |');
    lines.push('',r.better+' shorter waits · '+r.worse+' longer · '+r.unchanged+' unchanged','');
    for (const [file,minutes] of Object.entries(r.shifts))
      lines.push('- '+safe(file)+' · '+(minutes>0?'+':'')+minutes+' min');
    if (r.bounded) lines.push('','Search budget reached. Narrow the window or pin more workflows.');
    lines.push('','Trained on '+r.trainRuns+' runs. Replayed '+r.testJobs+' jobs from '+r.testRuns+
      ' later runs. Recorded cumulative wait was '+r.observed+' s. FIFO simulation with fixed durations and no external arrivals. No billing estimate.',
      '','Check trigger feasibility, deadlines and other runner pools before applying offsets.');
    return lines.join('\n')+'\n';
  }
  return {optimize,report};
}
if (typeof module!=='undefined') module.exports=createOptimizer(require('./history'));
