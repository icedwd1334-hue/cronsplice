'use strict';

const fs = require('node:fs');
const path = require('node:path');
const reports = require('../src/reports');

function readWorkflows(dir) {
  if (!dir || dir.startsWith('--')) throw Error('Expected path to a workflow directory');
  const files = [];
  let size = 0;
  for (const f of fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:1)) {
    if (!/\.ya?ml$/i.test(f.name)) continue;
    if (!f.isFile()) throw Error('Expected regular YAML files. Check '+f.name);
    const name = path.join(dir,f.name);
    const bytes = fs.statSync(name).size;
    size += bytes;
    if (bytes>1000000 || size>10000000) throw Error('Limit: 1 MB per file, 10 MB per directory');
    const text = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(fs.readFileSync(name));
    files.push({name:f.name,text});
  }
  return files;
}

function run(dir, flags, kube=false) {
  const workflows = require(kube?'../src/kube':'../src/workflows');
  const cfg = {}, seen = new Set();
  for (let i=0;i<flags.length;i++) {
    const k = flags[i];
    if (seen.has(k)) throw Error('Repeated option '+k);
    seen.add(k);
    if (['--json','--check','--patch','--summary','--html'].includes(k)) continue;
    if (!['--date','--limit','--days','--flex','--budget','--baseline',...(kube?['--zone','--duration']:[])].includes(k))
      throw Error('Unknown workflows option '+k);
    if (!flags[++i] || flags[i].startsWith('--')) throw Error('Missing value for '+k);
    cfg[k.slice(2)] = flags[i];
  }
  if (seen.has('--html') && seen.has('--json')) throw Error('Choose --html or --json');
  if (seen.has('--patch') && (seen.has('--json') || seen.has('--check') || seen.has('--html') || cfg.baseline))
    throw Error('--patch is only for standalone plans');
  const files = readWorkflows(dir);
  const snapshot = workflows.extract(files,cfg);
  const result = workflows.audit(snapshot,cfg);
  const time = m => new Date(Date.parse(result.date+'T00:00:00Z')+m*60000).toISOString().slice(0,16)+'Z';
  const ref = r => r.file+':'+r.line;
  let findings = result.collisions;
  if (cfg.baseline) {
    const baseFiles=readWorkflows(cfg.baseline);
    const old = baseFiles.length?workflows.audit(workflows.extract(baseFiles,cfg),{...cfg,date:result.date,flex:0}):{collisions:[],over:0};
    result.baselineOver=old.over;
    const existing = new Map(old.collisions.map(c=>[c.minute,c.count]));
    findings = findings.filter(c=>c.count>(existing.get(c.minute)||0));
    result.regressions = findings;
  }
  if (seen.has('--summary')) {
    const md=reports.markdown(result);
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);
    else process.stderr.write(md);
  }
  if (seen.has('--html')) console.log(reports.reviewHTML(result));
  else if (seen.has('--json')) console.log(JSON.stringify(result,null,2));
  else if (seen.has('--patch')) {
    if (result.nextOver===0) {
      const diff = workflows.patch(files,snapshot,result);
      process.stdout.write(diff);
      if (diff) console.error('Review patch context, matching schedule strings, deadlines and time comments before applying.');
    } else console.error('No fitting patch: '+result.status);
  } else {
    console.log(result.files+' files · '+result.rows.length+' rules · '+result.total+' scheduled starts · '+result.date+' + '+result.days+' days UTC');
    console.log(result.over+' minutes above '+result.limit+' starts/min · peak '+result.peak);
    if (cfg.baseline) console.log(findings.length+' new or worse minutes vs baseline');
    if (kube) {
      console.log(result.suspended.length+' suspended · same-resource policy estimates');
      for (const row of result.rows) console.log(row.resource+' · '+row.zone+(row.assumed?' (assumed)':'')+' · '+row.policy+' · '+row.duration+'m · '+row.overlaps+' '+row.impact);
    }
    for (const item of findings.slice(0,6))
      console.log(time(item.minute)+'  '+item.rows.map(i=>ref(result.rows[i])).join(', '));
    if (findings.length>6) console.log('… '+(findings.length-6)+' more. Use --json for every minute.');
    for (const r of result.rows.filter(r=>r.locked)) console.log('Locked '+ref(r)+' · '+r.locked);
    console.log(result.status.toUpperCase()+(result.edits===null ? '' :
      ' · '+result.edits+' edits · '+result.moved+' shifted starts · '+result.nextOver+' remaining minutes above limit'));
    for (const r of result.rows.filter(r=>r.shift)) console.log(ref(r)+'  '+r.cron+' → '+r.to+
      (r.comment?'  [review comment]':'')+(r.payload?'  [review event payload use]':''));
  }
  if (seen.has('--check') || cfg.baseline) return Number(findings.length>0);
  return result.nextOver===0 ? 0 : result.status==='unknown'?3:1;
}
module.exports = run;
module.exports.readWorkflows = readWorkflows;
