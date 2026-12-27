'use strict';

// Read schedule metadata only. No workflow steps, expressions, or commands run.
function createWorkflows(yaml, engine) {
  function extract(files) {
    const rules = [], seen = new Set();
    let size = 0;
    for (const {name,text} of [...files].sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)) {
      const fail = msg => {throw Error(name+': '+msg);};
      if (!/^[\w.-]+\.ya?ml$/i.test(name) || seen.has(name)) fail('expected a unique, simple workflow filename');
      seen.add(name);
      size += text.length;
      if (text.length>1000000 || size>10000000) fail('workflow input too large');
      const counter = new yaml.LineCounter();
      const doc = yaml.parseDocument(text,{lineCounter:counter,prettyErrors:false,version:'1.2'});
      if (doc.errors.length || doc.warnings.length) fail('unsupported or malformed YAML. Check the workflow before scanning.');
      if (!yaml.isMap(doc.contents) || doc.has('<<')) fail('expected a workflow mapping without merges');
      const events = doc.get('on',true);
      if (!events) fail('missing on mapping');
      if (!yaml.isMap(events)) {
        if (yaml.isScalar(events) && typeof events.value==='string' && events.value!=='schedule') continue;
        if (yaml.isSeq(events) && events.items.every(i=>yaml.isScalar(i) && i.value!=='schedule')) continue;
        fail('unsupported on declaration');
      }
      if (events.has('<<')) fail('merged event mapping');
      if (!events.has('schedule')) continue;
      const schedules = events.get('schedule',true);
      if (!yaml.isSeq(schedules) || !schedules.items.length) fail('expected a list in on.schedule');
      const reasons = [];
      if (/\bevent\b(?:\s|['"\][.])+schedule\b/i.test(text))
        reasons.push('event.schedule reference');
      const payload = /\bGITHUB_EVENT_PATH\b|\btoJSON\s*\(\s*github(?:\.event)?\s*\)/i.test(text);
      if (/do not edit|automatically generated|auto-generated/i.test(text) || /\.lock\.ya?ml$/i.test(name))
        reasons.push('generated file');
      for (const entry of schedules.items) {
        if (!yaml.isMap(entry) || entry.has('<<')) fail('schedule aliases and merges are unsupported');
        if (entry.has('timezone')) {
          try { engine.zoneInfo(entry.get('timezone')); } catch(e) {fail(e.message);}
        }
        if (entry.items.some(p=>!['cron','timezone'].includes(p.key.value))) fail('unexpected schedule key');
        const scalar = entry.get('cron',true);
        if (!yaml.isScalar(scalar) || typeof scalar.value!=='string' || !scalar.range || scalar.anchor)
          fail('expected a literal cron string');
        const [from,to] = scalar.range;
        const raw = text.slice(from,to);
        const match = /^(['"]?)([A-Za-z0-9*,/ \t-]+)\1$/.exec(raw);
        if (!match || match[2]!==scalar.value) fail('use a simple one-line cron value');
        const cron = match[2].trim().replace(/[ \t]+/g,' ');
        if (cron.split(' ').length!==5) fail('expected five cron fields');
        const line = counter.linePos(from).line;
        try { engine.parse(cron+' :'); } catch { fail('unsupported cron on line '+line); }
        const offset = from+match[1].length+match[2].search(/\S/);
        rules.push({file:name,line,cron,locked:reasons.join(', '),comment:!!scalar.comment,payload,
          ...(entry.has('timezone')?{zone:entry.get('timezone')}:{}),offset,length:cron.split(' ')[0].length});
      }
    }
    if (!files.length) throw Error('No YAML files selected.');
    if (rules.length>100) throw Error('Select at most 100 schedule entries.');
    return {files:files.length,rules};
  }

  function input(snapshot, flex) {
    if (!/^\d+$/.test(String(flex)) || +flex>59) throw Error('flex must be 0–59');
    return snapshot.rules.map((rule,i)=>
      '# @job name=trigger-'+(i+1)+' duration=1 weight=1 flex='+(rule.locked?0:+flex)+'\n'+rule.cron+' :'
    ).join('\n')+'\n';
  }

  function report(snapshot, result) {
    const {date,days,limit,status,series,edits,nodes,before,after} = result;
    const rows = snapshot.rules.map(({file,line,cron,locked,comment,payload},i)=>{
      const job = result.jobs[i];
      if (job.from!==cron || (locked && job.shift)) throw Error('Schedule mapping mismatch');
      const {zone='UTC',resource,policy,duration,assumed}=snapshot.rules[i];
      return {file,line,cron,locked:locked || (job.transition?'UTC offset change':''),comment,payload,
        zone,resource,policy,duration,assumed,shift:job.shift,to:job.to,runs:job.runs};
    });
    const collisions = [];
    const hours = Array(days*24).fill(0);
    const proposedHours = after?Array(days*24).fill(0):null;
    const violations = new Set();
    let total = 0;
    for (let i=0;i<series.before.length;i++) {
      const load = series.before[i];
      total += load;
      hours[Math.floor(i/60)] += load;
      if (after) proposedHours[Math.floor(i/60)] += series.after[i];
      if (load>limit) {
        collisions.push({minute:i,count:load});
        violations.add(i);
      }
    }
    // Calendar expansion for each original rule is independent of the search.
    const origins = new Map();
    if (collisions.length) {
      for (const [index,row] of rows.entries()) {
        const single = engine.analyze(row.cron+' :',{date,days,duration:1,limit:1,zones:[row.zone],github:!snapshot.kube});
        for (const minute of violations) if (single.series.before[minute]) {
          if (!origins.has(minute)) origins.set(minute,[]);
          origins.get(minute).push(index);
        }
      }
    }
    for (const incident of collisions) {
      incident.rows = origins.get(incident.minute);
      if (incident.rows?.length!==incident.count) throw Error('Inconsistent collision count');
    }
    const sum = {date,days,limit,status,nodes,files:snapshot.files,total,edits,
      moved:after ? rows.reduce((n,r)=>n+(r.shift?r.runs:0),0) : null,
      peak:before.peak,over:before.over,nextPeak:after?.peak??null,nextOver:after?.over??null,
      rows,collisions,hours,proposedHours};
    if (after && rows.length) {
      const replay = engine.check(rows.map(r=>r.to+' :').join('\n'),{date,days,limit,duration:1,zones:rows.map(r=>r.zone),github:!snapshot.kube});
      if (replay.before.over || replay.before.peak!==after.peak) throw Error('Replay failed');
    }
    return sum;
  }

  function audit(snapshot, opts={}) {
    const {date,days=30,limit=1,flex=5,budget} = opts;
    const source = input(snapshot,flex);
    // Use a never-matching date to validate an empty baseline's options.
    if (!snapshot.rules.length) return report(snapshot,engine.analyze('0 0 31 2 * :',{date,days,limit,budget}));
    return report(snapshot,engine.analyze(source,{date,days,limit,budget,byRuns:true,zones:snapshot.rules.map(r=>r.zone),github:!snapshot.kube}));
  }

  function patch(files,snapshot,r,read=extract,dir='.github/workflows/') {
    if (r.nextOver!==0) throw Error('A fitting plan is required');
    const diffs = [], updated = [];
    for (const file of files) {
      const indices = r.rows.flatMap((row,i)=>row.file===file.name && row.shift ? [i] : []);
      let text = file.text;
      for (const i of indices.reverse()) {
        const {locked,offset,length,cron} = snapshot.rules[i];
        if (locked || text.slice(offset,offset+length)!==cron.split(' ')[0]) throw Error('Unsafe edit or stale source');
        text = text.slice(0,offset)+r.rows[i].to.split(' ')[0]+text.slice(offset+length);
      }
      updated.push({name:file.name,text});
      if (text===file.text) continue;
      const path = dir+file.name;
      const a = file.text.split('\n'), b = text.split('\n');
      const ends = text.endsWith('\n');
      if (ends) { a.pop(); b.pop(); }
      const chunks = [];
      for (let i=0;i<a.length;i++) if (a[i]!==b[i]) {
        const start = Math.max(0,i-3), end = Math.min(a.length,i+4);
        if (chunks.length && chunks.at(-1).end>=start) chunks.at(-1).end=end;
        else chunks.push({start,end});
      }
      diffs.push('diff --git a/'+path+' b/'+path,'--- a/'+path,'+++ b/'+path);
      for (const {start,end} of chunks) {
        const range = (start+1)+','+(end-start);
        diffs.push('@@ -'+range+' +'+range+' @@');
        for (let i=start;i<end;i++) {
          const emit = line => {
            diffs.push(line);
            if (!ends && i===a.length-1) diffs.push('\\ No newline at end of file');
          };
          if (a[i]===b[i]) emit(' '+a[i]);
          else { emit('-'+a[i]); emit('+'+b[i]); }
        }
      }
    }
    const again = read(updated);
    if (again.rules.length!==r.rows.length || again.rules.some((x,i)=>x.cron!==r.rows[i].to || x.file!==r.rows[i].file))
      throw Error('Proposed YAML failed round trip');
    return diffs.length ? diffs.join('\n')+'\n' : '';
  }
  return {extract,input,report,audit,patch};
}
if (typeof module!=='undefined') module.exports=createWorkflows(require('../vendor/yaml'),require('./engine'));
