'use strict';
const fs=require('node:fs');
const api=require('../src/history');

async function collect(repository,{runs=20,workflow}={},request=fetch) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository) || repository.split('/').some(n=>/^\.+$/.test(n)) ||
      (workflow && !/^[\w.-]+\.ya?ml$/.test(workflow))) throw Error('Expected owner/repository and optional workflow filename');
  if (!Number.isInteger(runs) || runs<1 || runs>100) throw Error('--runs must be 1–100');
  const jobs=[], runners=new Map(), skipped={notAssigned:0,invalid:0};
  async function get(path) {
    const token=process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
    const response=await request('https://api.github.com/repos/'+repository+'/actions/'+path,{
      headers:{Accept:'application/vnd.github+json',...(token?{Authorization:'Bearer '+token}:{})},
      signal:AbortSignal.timeout(30000),redirect:'error'
    });
    if (!response.ok) throw Error('GitHub API '+response.status+'; check the repository, Actions read access and API rate limit');
    return response.json();
  }
  const prefix=workflow?'workflows/'+workflow+'/':'';
  const batch=await get(prefix+'runs?event=schedule&status=completed&per_page='+runs);
  const visited=new Set();
  for (const r of batch.workflow_runs) {
    if (r.event!=='schedule' || !Number.isSafeInteger(r.id) || visited.has(r.id)) continue;
    visited.add(r.id);
    for (let page=1;page<=100;page++) {
      const data=await get('runs/'+r.id+'/jobs?filter=all&per_page=100&page='+page);
      for (const j of data.jobs) {
        if (!j.runner_name || j.conclusion==='skipped') {skipped.notAssigned++; continue;}
        const [a,b,c]=[j.created_at,j.started_at,j.completed_at].map(t=>Date.parse(t)/1000);
        if (![a,b,c].every(Number.isInteger) || a>b || b>c || !j.conclusion) {skipped.invalid++; continue;}
        if (!runners.has(j.runner_name)) runners.set(j.runner_name,'R'+(runners.size+1));
        jobs.push([String(j.id),String(r.id),r.path || r.name,(j.labels||[]).slice().sort().join(',')||'unknown',a,b,c,j.conclusion,runners.get(j.runner_name),j.name,r.head_sha]);
      }
      if (page*100>=data.total_count || data.jobs.length<100) break;
      if (page===100) throw Error('Too many pages; narrow the workflow');
    }
  }
  const result={repository,jobs,skipped,runsScanned:visited.size};
  if (!jobs.length) throw Error('No assigned jobs with usable timestamps. Check the selected scheduled runs.');
  api.decode(result);
  return result;
}

function args(flags,allowed) {
  const out={};
  for (let i=0;i<flags.length;i++) {
    const key=flags[i].slice(2);
    if (!flags[i].startsWith('--') || !allowed.includes(key) || Object.hasOwn(out,key)) throw Error('Unexpected option '+flags[i]);
    if (['html','json'].includes(key)) { out[key]=true; continue; }
    if (!flags[++i] || flags[i].startsWith('--')) throw Error('Missing value for '+key);
    out[key]=['runs','slots','flex'].includes(key)?Number(flags[i]):flags[i];
  }
  if (out.json && out.html) throw Error('Choose --json or --html');
  return out;
}

function history(file,flags) {
  const cfg=args(flags,['slots','flex','json','compare','plan','html']);
  const read=f=>JSON.parse(fs.readFileSync(f==='-'?0:f,'utf8').replace(/^\uFEFF/,''));
  const data=read(file),r=api.analyze(data,cfg);
  if (cfg.compare) r.comparison=api.compare(data,read(cfg.compare));
  if (cfg.plan) r.plan=api.replayPlan(data,read(cfg.plan),cfg.slots);
  if (cfg.json) console.log(JSON.stringify(r,null,2));
  else if (cfg.html) console.log(require('../src/reports').historyHTML(r));
  else {
    console.log(r.repository+' · '+r.observed.jobs+' observed jobs · all durations in seconds');
    if (r.plan) {
      console.log('Fixed YAML plan · full sample · '+r.plan.pools.length+' matched pools');
      for (const x of r.plan.excluded) console.log('  Skipped '+x);
      for (const x of r.plan.pools) console.log('  '+x.pool+' · '+x.affected+'/'+x.jobs+' jobs moved · total wait '+x.before.total+' → '+x.after.total+' · max '+x.before.max+' → '+x.after.max);
    }
    if (r.backoff) console.log('Backoff replay · '+r.backoff.skipped+' jobs skipped · '+r.backoff.seconds+' execution seconds · '+r.backoff.successes+' successes missed');
    for (const {pool,observed:o,model:m} of r.pools) {
      console.log(pool+' · wait p50 '+o.wait.p50+' / p95 '+o.wait.p95+' / max '+o.wait.max+
        ' · failed job time '+o.failedSeconds+' · cancelled job time '+o.cancelledSeconds);
      if (m) console.log('  Replay '+m.testJobs+' held-out jobs · '+m.slots+' slots · wait sum '+m.base.total+
        ' → shifted '+(m.moved?.total??'untested')+' / extra slot '+m.extra.total+' · fixed work '+m.work);
      else console.log('  Need at least three distinct runs to replay.');
      if (m?.atPeak) console.log('  Sensitivity at observed peak of '+m.atPeak.slots+' slots · '+m.atPeak.base+' → '+(m.atPeak.moved??'untested'));
    }
    for (const c of r.comparison||[]) console.log('Observed p95 delta · '+c.pool+' · '+c.workflow+' · '+(c.p95Delta??'unmatched'));
    console.log('Replay is a scenario, not measured savings. Failed execution time is a review signal.');
  }
  return 0;
}
module.exports={collect,history,args};
