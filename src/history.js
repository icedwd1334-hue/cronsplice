'use strict';

function createHistory() {
  const sum = a=>a.reduce((n,x)=>n+x,0);
  const id = value=>/^[1-9]\d*$/.test(String(value));
  function decode(data) {
    const repo = data?.repository;
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !Array.isArray(data.jobs) || !data.jobs.length || data.jobs.length>20000)
      throw Error('Expected repository and 1–20,000 job records. See docs/history.md');
    const ids = new Set();
    return data.jobs.map((row,i)=>{
      if (!Array.isArray(row)) throw Error('Expected compact job arrays.');
      const [job,run,workflow,pool,created,start,end,result,runner,name,sha] = row;
      if (!id(job) || !id(run) || ids.has(String(job)) ||
          ![job,run].every(x=>typeof x==='string' || Number.isSafeInteger(x)) ||
          ![workflow,pool,result].every(x=>typeof x==='string' && x.length>0 && x.length<=500) ||
          (name!=null && (typeof name!=='string' || name.length>1000)) ||
          (sha!=null && !/^[a-f0-9]{40,64}$/i.test(sha)) ||
          ![created,start,end].every(x=>Number.isInteger(x) && x>0 && x<1e11) || created>start || start>end)
        throw Error('Invalid or repeated job at row '+(i+1));
      ids.add(String(job));
      return {job:String(job),run:String(run),workflow,pool,created,start,end,result,runner,name,sha,wait:start-created,work:end-start};
    }).sort((a,b)=>a.created-b.created || a.job.localeCompare(b.job,'en'));
  }
  function stats(values) {
    const v=values.slice().sort((a,b)=>a-b);
    return {p50:(v[Math.floor((v.length-1)/2)]+v[Math.floor(v.length/2)])/2,p95:v[Math.ceil(v.length*.95)-1],max:v.at(-1),total:sum(v)};
  }
  function observed(rows) {
    const failed=rows.filter(x=>x.result==='failure');
    const cancelled=rows.filter(x=>x.result==='cancelled');
    const worst=rows.reduce((w,r)=>r.wait>w.wait?r:w);
    const events=rows.flatMap(r=>r.work?[[r.start,1],[r.end,-1]]:[]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    let peak=0,active=0;
    for (const [,v] of events) {active+=v; peak=Math.max(peak,active);}
    const runners=new Set(rows.map(r=>r.runner).filter(Boolean)).size;
    return {jobs:rows.length,runs:new Set(rows.map(r=>r.run)).size,peak,runners,wait:stats(rows.map(x=>x.wait)),
      work:sum(rows.map(x=>x.work)),failed:failed.length,failedSeconds:sum(failed.map(x=>x.work)),
      cancelled:cancelled.length,cancelledSeconds:sum(cancelled.map(x=>x.work)),worstJob:worst.job,worstRun:worst.run};
  }

  // Keep at most 120 representative jobs in chronological order. Each
  // bucket contributes its longest wait and that same job's execution.
  function timeline(rows) {
    const count=Math.min(120,rows.length), points=[];
    for (let i=0;i<count;i++) {
      const first=Math.floor(i*rows.length/count), end=Math.floor((i+1)*rows.length/count);
      let row=rows[first];
      for (let j=first+1;j<end;j++) if (rows[j].wait>row.wait) row=rows[j];
      const {job,run,created,wait,work,result}=row;
      points.push({job,run,created,wait,work,result});
    }
    return points;
  }

  // Fixed execution times, one shared FIFO pool per exact label set.
  // Arrivals are shifted together within each workflow. No attempt is
  // made to learn hidden runner availability from observed queue times.
  function fifo(rows,slots,shifts,byJob) {
    const available=Array(slots).fill(-Infinity), waits=[];
    const arrivals=rows.map((x,i)=>[x.created+(shifts.get(x.workflow)||0)*60,i]);
    arrivals.sort((a,b)=>a[0]-b[0] || a[1]-b[1]);
    for (const [t,i] of arrivals) {
      let lane=0;
      for (let j=1;j<slots;j++) if (available[j]<available[lane]) lane=j;
      const at=Math.max(t,available[lane]);
      waits.push(at-t);
      if (byJob) byJob.set(rows[i].job,at-t);
      available[lane]=at+rows[i].work;
    }
    return stats(waits);
  }
  function simulate(rows,slots,flex) {
    const runs=[...new Set(rows.map(j=>j.run))];
    if (runs.length<3) return null;
    const cut=Math.floor(runs.length*2/3);
    const training=new Set(runs.slice(0,cut));
    const train=rows.filter(x=>training.has(x.run)), test=rows.filter(x=>!training.has(x.run));
    const plan=new Map();
    let score=fifo(train,slots,plan).total;
    const names=[...new Set(train.map(x=>x.workflow))].sort();
    const search=names.length<=32 && train.length*names.length*(2*flex+1)<=2000000;
    if (search && names.length>1) for (const name of names) {
      let best=0;
      for (let step=1;step<=flex;step++) for (const shift of [step,-step]) {
        plan.set(name,shift);
        const cost=fifo(train,slots,plan).total;
        if (cost<score) { score=cost; best=shift; }
      }
      if (best) plan.set(name,best);
      else plan.delete(name);
    }
    const base=fifo(test,slots,new Map());
    const moved=search ? fifo(test,slots,plan) : null;
    const extra=fifo(test,slots+1,new Map());
    return {slots,flex,trainRuns:cut,testRuns:runs.length-cut,testJobs:test.length,observed:observed(test),base,moved,extra,
      shifts:Object.fromEntries(plan),savedByShift:moved?base.total-moved.total:null,
      savedBySlot:base.total-extra.total,work:sum(test.map(x=>x.work))};
  }
  // A bounded backoff: skip a single next invocation, then require two
  // fresh completed failures. Never use the skipped outcome in a decision.
  function backoff(rows) {
    const state=new Map(), candidates=[];
    let eligible=0;
    for (const x of rows) {
      if (!x.name || !x.sha) continue;
      eligible++;
      const key=JSON.stringify([x.workflow,x.pool,x.name]);
      const last=state.get(key);
      const prior=last && last.sha===x.sha && last.end<=x.created && last.run!==x.run?last.failures:0;
      if (prior>=2) {
        candidates.push(x);
        state.delete(key);
      } else state.set(key,{sha:x.sha,end:x.end,run:x.run,failures:x.result==='failure'?prior+1:0});
    }
    if (!eligible) return null;
    return {eligible,skipped:candidates.length,seconds:sum(candidates.map(x=>x.work)),
      successes:candidates.filter(x=>x.result==='success').length,
      failed:candidates.filter(x=>x.result==='failure').length,
      jobs:candidates.map(({job,run,workflow,name,work,result})=>({job,run,workflow,name,work,result}))};
  }
  // A run carries the workflow path but not the matching schedule entry.
  // Only a single literal trigger per path can be attributed safely here.
  function replayPlan(data,plan,slots=1) {
    if (!Number.isInteger(slots) || slots<1 || slots>64) throw Error('Expected 1–64 slots');
    if (!plan || plan.suspended || plan.nextOver!==0 || !Array.isArray(plan.rows) || plan.rows.length>100)
      throw Error('Expected a fitting workflows --json plan');
    const rows=decode(data), paths=new Map(), shifts=new Map(), excluded=[];
    for (const r of plan.rows) {
      if (!r || !/^[\w.-]+\.ya?ml$/i.test(r.file) || !Number.isInteger(r.shift) || Math.abs(r.shift)>59 || (r.shift && r.locked))
        throw Error('Invalid proposed workflow shift');
      const file='.github/workflows/'+r.file;
      if (!paths.has(file)) paths.set(file,[]);
      paths.get(file).push(r.shift);
    }
    const names=new Set(rows.map(r=>r.workflow));
    for (const [path,values] of paths) {
      if (!values.some(Boolean)) continue;
      if (values.length!==1) excluded.push(path+' · multiple triggers');
      else if (!names.has(path)) excluded.push(path+' · no matching jobs');
      else shifts.set(path,values[0]);
    }
    const grouped=new Map();
    for (const row of rows) {
      if (!grouped.has(row.pool)) grouped.set(row.pool,[]);
      grouped.get(row.pool).push(row);
    }
    const pools=[];
    for (const [pool,jobs] of grouped) {
      const affected=jobs.filter(x=>shifts.has(x.workflow)).length;
      if (!affected) continue;
      const before=fifo(jobs,slots,new Map()), after=fifo(jobs,slots,shifts);
      pools.push({pool,jobs:jobs.length,affected,before,after,saved:before.total-after.total});
    }
    return {slots,shifts:Object.fromEntries(shifts),excluded,pools};
  }
  function analyze(data,{slots=1,flex=5}={}) {
    if (![slots,flex].every(Number.isInteger) || slots<1 || slots>64 || flex<0 || flex>30)
      throw Error('Use 1–64 slots and 0–30 minutes of flex');
    const rows=decode(data);
    const groups=new Map();
    for (const row of rows) {
      if (!groups.has(row.pool)) groups.set(row.pool,[]);
      groups.get(row.pool).push(row);
    }
    return {repository:data.repository,first:rows[0].created,last:rows.at(-1).created,observed:observed(rows),backoff:backoff(rows),
      pools:Array.from(groups,([pool,items])=>{
        const obs=observed(items), model=simulate(items,slots,flex);
        if (model && obs.peak!==slots && obs.peak>0 && obs.peak<=64) {
          const atPeak=simulate(items,obs.peak,flex);
          model.atPeak={slots:obs.peak,base:atPeak.base.total,moved:atPeak.moved?.total??null};
        }
        const review=items.filter(x=>['failure','cancelled'].includes(x.result)).sort((a,b)=>b.work-a.work)
          .slice(0,10).map(({workflow,name,created,work,job,run,result})=>({workflow,name,created,work,job,run,result}));
        return {pool,observed:obs,model,review,timeline:timeline(items),workflows:new Set(items.map(x=>x.workflow)).size};
      })
        .sort((a,b)=>b.observed.wait.total-a.observed.wait.total)};
  }
  function compare(a,b) {
    if (a.repository!==b.repository) throw Error('Use the same repository for both periods');
    const left=decode(a),right=decode(b);
    const ids=new Set(left.map(j=>j.run));
    if (left.at(-1).created>=right[0].created || right.some(j=>ids.has(j.run))) throw Error('Comparison requires two ordered, non-overlapping run cohorts');
    const groups=new Map();
    for (const [i,rows] of [left,right].entries()) for (const row of rows) {
      const k=JSON.stringify([row.pool,row.workflow]);
      if (!groups.has(k)) groups.set(k,[[],[]]);
      groups.get(k)[i].push(row);
    }
    return Array.from(groups,([key,[l,r]])=>{
      const [pool,workflow]=JSON.parse(key);
      const before=l.length?observed(l):null, after=r.length?observed(r):null;
      return {pool,workflow,before,after,p95Delta:before&&after?after.wait.p95-before.wait.p95:null};
    });
  }
  function cliReplay(runs,shift=1) {
    const overlaps=delta=>{
      let total=0;
      for (const a of runs.filter(x=>x.file==='bump-go.yml')) for (const b of runs.filter(x=>x.file!=='bump-go.yml')) {
        const t=Date.parse(a.created)/1000+delta*60,s=Date.parse(b.created)/1000;
        total+=Math.max(0,Math.min(t+a.duration,s+b.duration)-Math.max(t,s));
      }
      return total;
    };
    return {runs:runs.length,original:overlaps(0),shifted:overlaps(shift)};
  }
  return {analyze,compare,decode,cliReplay,replayPlan,fifo};
}
if (typeof module!=='undefined') module.exports=createHistory();
