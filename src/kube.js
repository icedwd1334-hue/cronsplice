'use strict';

function createKube(yaml,engine,workflows) {
  const macros={'@hourly':'0 * * * *','@daily':'0 0 * * *','@midnight':'0 0 * * *',
    '@weekly':'0 0 * * 0','@monthly':'0 0 1 * *','@yearly':'0 0 1 1 *','@annually':'0 0 1 1 *'};
  function extract(files,{zone='UTC',duration=5}={}) {
    engine.zoneInfo(zone);
    const minutes=n=>{
      if (!/^\d+$/.test(String(n)) || +n<1 || +n>1440) throw Error('Expected duration of 1–1440 minutes');
      return +n;
    };
    minutes(duration);
    const rules=[], suspended=[], names=new Set(), resources=new Set();
    let count=0;
    for (const {name,text} of [...files].sort((a,b)=>a.name<b.name?-1:1)) {
      const fail=msg=>{throw Error(name+': '+msg);};
      if (!/^[\w.-]+\.ya?ml$/i.test(name) || names.has(name)) fail('Expected a unique simple YAML filename');
      names.add(name);
      count+=text.length;
      if (text.length>1000000 || count>10000000) fail('Manifest too large');
      const lc=new yaml.LineCounter();
      for (const doc of yaml.parseAllDocuments(text,{lineCounter:lc,prettyErrors:false})) {
        if (doc.errors.length || doc.warnings.length) fail('Malformed YAML');
        if (doc.contents==null || (yaml.isScalar(doc.contents) && doc.contents.value==null)) continue;
        if (!yaml.isMap(doc.contents) || doc.has('<<') || typeof doc.get('kind')!=='string' || /List$/.test(doc.get('kind')))
          fail('Use separate YAML documents, without merges or Lists');
        if (doc.get('kind')!=='CronJob') continue;
        const spec=doc.get('spec'), meta=doc.get('metadata');
        if (doc.get('apiVersion')!=='batch/v1' || !yaml.isMap(spec) || !yaml.isMap(meta) || spec.has('<<') || meta.has('<<'))
          fail('Expected batch/v1 CronJob with literal metadata and spec');
        const ns=meta.get('namespace')??'default', id=meta.get('name');
        if (![ns,id].every(x=>typeof x==='string' && /^[a-z0-9][a-z0-9.-]*$/.test(x))) fail('Expected resource name and namespace');
        const resource=ns+'/'+id;
        if (resources.has(resource)) fail('Duplicate '+resource);
        resources.add(resource);
        if (spec.has('suspend') && typeof spec.get('suspend')!=='boolean') fail('Expected boolean suspend');
        if (spec.get('suspend')) {suspended.push(resource); continue;}
        const policy=spec.get('concurrencyPolicy')??'Allow', tz=spec.has('timeZone')?spec.get('timeZone'):zone;
        if (!['Allow','Replace','Forbid'].includes(policy)) fail('Invalid concurrencyPolicy');
        engine.zoneInfo(tz);
        const scalar=spec.get('schedule',true);
        if (!yaml.isScalar(scalar) || !scalar.range || scalar.anchor || typeof scalar.value!=='string') fail('Expected literal schedule');
        const [start,end]=scalar.range;
        const raw=text.slice(start,end), match=/^(['"]?)([A-Za-z0-9*,/@? \t-]+)\1$/.exec(raw);
        if (!match || match[2]!==scalar.value) fail('Use a one-line schedule');
        const expr=scalar.value.trim().replace(/\s+/g,' ');
        const macro=Object.hasOwn(macros,expr);
        const cron=macro?macros[expr]:expr.split(' ').map(x=>x==='?'?'*':x).join(' ');
        if (cron.split(' ').length!==5 ||
            /(^|[,-])0*7(?:$|[,\-/])/.test(cron.split(' ')[4])) fail('Use five fields and weekday 0–6');
        engine.parse(cron+' :');
        const annotation=meta.getIn(['annotations','cronsplice.io/duration']);
        const locked=macro || expr.includes('?') || /do not edit|auto-generated/i.test(text);
        rules.push({file:name,line:lc.linePos(start).line,cron,resource,policy,zone:tz,assumed:!spec.has('timeZone'),
          duration:minutes(annotation??duration),locked:locked?'macro, ? or generated file':'',comment:!!scalar.comment,
          offset:start+match[1].length+match[2].search(/\S/),length:cron.split(' ')[0].length});
      }
    }
    if (!files.length || rules.length>100) throw Error('Select YAML files with at most 100 active CronJobs');
    return {kube:true,rules,files:files.length,suspended,defaults:{zone,duration}};
  }

  function describe(snapshot,r) {
    r.suspended=snapshot.suspended;
    for (const row of r.rows) {
      const job=engine.parse(row.cron+' :').jobs[0];
      const starts=engine.schedule(job,Date.parse(r.date+'T00:00:00Z'),r.days,row.zone);
      let busy=-Infinity, overlaps=0;
      for (const t of starts) {
        if (busy>t) {
          if (t>=0) overlaps++;
          if (row.policy==='Forbid') continue;
        }
        busy=t+row.duration;
      }
      row.overlaps=overlaps;
      row.impact={Allow:'concurrent',Replace:'replacement',Forbid:'blocked'}[row.policy];
    }
    return r;
  }
  return {extract,report:(s,d)=>describe(s,workflows.report(s,d)),audit:(s,c)=>describe(s,workflows.audit(s,c)),
    patch:(files,s,r)=>workflows.patch(files,s,r,f=>extract(f,s.defaults),'')};
}
if (typeof module!=='undefined') module.exports=createKube(require('../vendor/yaml'),require('./engine'),require('./workflows'));
