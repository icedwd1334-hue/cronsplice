'use strict';
const fs=require('node:fs');
const {optimize,report}=require('../src/optimizer');
const workflows=require('../src/workflows');
const engine=require('../src/engine');

function bind(data,files) {
  const source=workflows.extract(files);
  const allowed=new Map(),counts=new Map(),pools=new Map();
  for (const {file} of source.rules) counts.set(file,(counts.get(file)||0)+1);
  for (const j of data.jobs) {
    const key=j[2];
    if (!pools.has(key)) pools.set(key,new Set());
    pools.get(key).add(j[3]);
  }
  for (const row of source.rules) {
    const name='.github/workflows/'+row.file;
    if (counts.get(row.file)!==1 || row.locked || row.payload || (row.zone && row.zone!=='UTC') ||
        pools.get(name)?.size!==1) continue;
    allowed.set(name,engine.parse(row.cron+' :').jobs[0].fields[0]);
  }
  function allow(name,d) {
    const mins=allowed.get(name);
    return !!mins && mins[0]+d>=0 && mins.at(-1)+d<60;
  }
  function patch(r) {
    if (!r.saved || r.saved<0 || r.warning || r.worse || r.bounded)
      throw Error('Patch withheld. Require less total wait, no slower test jobs and a complete search pass.');
    const rows=source.rules.map(row=>{
      const name='.github/workflows/'+row.file;
      const shift=r.shifts[name]||0;
      if (shift && !allow(name,shift)) throw Error('Unsupported shift');
      const to=shift?row.cron.replace(/^\S+/,allowed.get(name).map(m=>m+shift).join(',')):row.cron;
      return {...row,shift,to};
    });
    // Require a clear calendar for this checkout, including unedited rules.
    const result=engine.check(rows.map(row=>row.to+' :').join('\n'),{
      days:30,limit:1,duration:1,github:true,zones:rows.map(row=>row.zone||'UTC')
    });
    if (result.before.over) throw Error('Patch withheld. Proposed schedule exceeds one start/minute in the next 30 UTC days.');
    return workflows.patch(files,source,{rows,nextOver:0});
  }
  return {allow,patch};
}

function run(args) {
  const input=args[0]?.startsWith('--')?null:args.shift();
  const cfg={locked:[]};
  let dir,patch=false,json=false,md=false;
  const seen=new Set();
  while (args.length) {
    const k=args.shift();
    if (k!=='--pin' && seen.has(k)) throw Error('Repeated option '+k);
    seen.add(k);
    if (k==='--patch') patch=true;
    else if (k==='--json') json=true;
    else if (k==='--markdown') md=true;
    else if (k==='--protect') cfg.protect=true;
    else {
      const value=args.shift();
      if (!value || value.startsWith('--')) throw Error('Missing value for '+k);
      if (k==='--pin') cfg.locked.push(value);
      else if (k==='--pool') cfg.pool=value;
      else if (k==='--workflows') dir=value;
      else if (['--slots','--flex','--edits'].includes(k) && /^\d+$/.test(value)) cfg[k.slice(2)]=Number(value);
      else throw Error('Invalid option '+k);
    }
  }
  if (Number(json)+Number(patch)+Number(md)>1) throw Error('Select one output format');
  if (patch && !dir) throw Error('--patch requires --workflows DIR');
  if (dir && !input) throw Error('Provide job history for your own workflow directory');
  const data=input?JSON.parse(fs.readFileSync(input==='-'?0:input,'utf8').replace(/^\uFEFF/,'')):
    require('../examples/history/shared-workflows.json');
  let binding;
  if (dir) {
    require('../src/history').decode(data);
    binding=bind(data,require('./workflows').readWorkflows(dir));
    cfg.allow=binding.allow;
  }
  const r=optimize(data,cfg);
  if (patch) {
    process.stdout.write(binding.patch(r));
    console.error('Check repository, revisions, dependencies and deadlines before applying this diff.');
  } else if (md) process.stdout.write(report(r));
  else if (json) console.log(JSON.stringify(r,null,2));
  else {
    console.log(r.repository+' · '+r.pool+' · '+r.slots+' slot(s) · '+r.testJobs+' test jobs');
    console.log('Simulated total wait   '+r.base.total+' s → '+r.moved.total+' s');
    console.log('Longest wait           '+r.base.max+' s → '+r.moved.max+' s');
    console.log('One extra slot         '+r.extra.total+' s (original timing)');
    console.log(r.better+' shorter · '+r.worse+' longer · '+r.unchanged+' unchanged');
    for (const [key,n] of Object.entries(r.shifts)) console.log('  '+(n>0?'+':'')+n+' min   '+key.replace(/\p{Cc}/gu,' '));
    console.log(r.decision+' · '+r.trainRuns+' training runs · '+r.testRuns+' test runs');
    if (r.bounded) console.log('Budget reached. Pin workflows or reduce --flex.');
    if (!dir) console.log('Timing simulation only. Supply --workflows DIR to restrict shifts to editable schedules.');
  }
  return 0;
}
module.exports=run;
module.exports.bindWorkflows=bind;
