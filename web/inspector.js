'use strict';

let focusMinute = 0;
let incidents = [];

function setupInspector() {
  const {assumptions, stress, jobs, before, series, limit} = result;
  focusMinute = before.at;
  incidents = [];
  for (let t=0; t<series.before.length; t++) {
    if (series.before[t]<=limit) continue;
    const last = incidents.at(-1);
    if (last && last.end===t) {
      last.end++;
      if (series.before[t]>series.before[last.peak]) last.peak = t;
    } else incidents.push({start:t,end:t+1,peak:t});
  }
  const hints = [];
  if (assumptions.defaultRuntime)
    hints.push(assumptions.defaultRuntime+' of '+jobs.length+' jobs use the '+assumptions.runtime+' min default.');
  if (assumptions.locked===jobs.length && before.over)
    hints.push('All jobs are locked. Allow movement only for jobs you can shift.');
  $('assumptions').hidden = !hints.length;
  $('coverage').textContent = hints.join(' ');
  $('resilience').hidden = !stress;
  if (!stress) return;
  const {failure,safePad} = stress;
  $('margin').textContent = failure ? 'Runtime stress test · +'+failure.pad+' min per run' :
    'Fixed plan fits through +'+safePad+' min per run';
  $('risk').textContent = failure ?
    num(failure.over)+' min over capacity · Peak '+failure.peak+' at '+utc(failure.at)+' UTC · '+
      failure.lines.slice(0,6).map(n=>'L'+n).join(', ')+(failure.lines.length>6?'…':'') :
    'Reached the test ceiling. Padding is measured from the original runtimes.';
  $('harden').hidden = !failure;
  if (failure) {
    $('harden').textContent = 'Replan with +'+failure.pad+' min';
    $('harden').onclick = () => { $('pad').value = failure.pad; run(); };
  }
}

function inspectAt(t) {
  focusMinute = t;
  start = Math.floor(t/span)*span;
  plot();
}

function drawLanes() {
  const {series,limit} = result, at = focusMinute;
  const current = incidents.findIndex(x=>x.start<=at && at<x.end);
  const next = incidents.findIndex(x=>x.start>at);
  const prev = current>=0 ? current-1 : (next<0?incidents.length:next)-1;
  $('prior').disabled = prev<0;
  $('later').disabled = next<0;
  $('prior').onclick = ()=>inspectAt(incidents[prev].peak);
  $('later').onclick = ()=>inspectAt(incidents[next].peak);
  $('episode').textContent = (current<0?'':num(current+1)+' / ')+num(incidents.length)+' overloads';
  $('when').textContent = utc(at)+' UTC';
  const hour = Math.floor(at/60)*60;
  const minute = at-hour;
  const entries = api.inspect(text,result,hour,60)
    .filter(r=>r.before[minute] || r.after?.[minute]);
  $('incident').textContent = num(series.before[at])+' slots in use'+
    (series.after?' → '+num(series.after[at])+' proposed':'')+' · Limit '+limit+
    (current>=0?' · Overload lasts '+num(incidents[current].end-incidents[current].start)+' min':'');
  const axis = node('div','','track axis');
  for (const offset of [0,15,30,45,60]) axis.append(node('span',utc(hour+offset).slice(-5)));
  const header = node('div','','lane');
  header.append(node('span','Jobs at cursor'),axis,node('span','Move'));
  const lines = entries.map(({job,before,after})=>{
    const lane = node('div','','lane');
    const name = node('div','','jobName');
    name.append(node('small','L'+job.line),node('span',job.name));
    const track = node('div','','track');
    for (const [k,values] of [before,after].entries()) {
      if (!values) continue;
      for (let i=0; i<60;) {
        const a = i++;
        if (!values[a]) continue;
        while (i<60 && values[i]===values[a]) i++;
        const bar = node('span','',k?'proposed':'existing');
        bar.style.left = a/60*100+'%';
        bar.style.width = (i-a)/60*100+'%';
        bar.title = job.name+' · '+utc(hour+a).slice(-5)+'–'+utc(hour+i).slice(-5)+' · '+values[a]+' slots';
        track.append(bar);
      }
    }
    const cursor = node('span','','cursor');
    cursor.style.left = (minute+.5)/60*100+'%';
    track.append(cursor);
    const move = job.shift ? (job.shift>0?'+':'')+job.shift+'m' :
      !job.flex ? 'Locked' : job.options===1 ? 'Fixed' : after ? '0m' : '±'+job.flex+'m';
    lane.append(name,track,node('span',move,job.shift?'shift':''));
    return lane;
  });
  $('lanes').replaceChildren(header,...lines);
  if (!lines.length) $('lanes').append(node('p','No jobs at this minute.'));
}

function editRules() {
  const jobs = result.jobs;
  const controls = jobs.map(job=>{
    const tr = node('tr','');
    const selected = document.createElement('input');
    selected.type = 'checkbox';
    selected.setAttribute('aria-label','Select line '+job.line);
    const td = node('td','');
    td.append(selected);
    const name = node('td','');
    name.append(node('small','L'+job.line),document.createTextNode(job.name));
    tr.append(td,name);
    const fields = {};
    for (const [key,min,max] of [['duration',1,1440-result.pad],['weight',1,1000],['flex',0,59]]) {
      const field = fields[key] = document.createElement('input');
      Object.assign(field,{type:'number',min,max,required:true,value:job[key]});
      field.setAttribute('aria-label',key+' line '+job.line);
      const cell = node('td','');
      cell.append(field);
      tr.append(cell);
    }
    return {tr,job,fields,selected};
  });
  $('ruleRows').replaceChildren(...controls.map(c=>c.tr));
  $('history').open = false;
  $('csv').value = $('csvFile').value = $('sampleInfo').textContent = '';
  $('csvFile').onchange = async () => {
    const f = $('csvFile').files[0];
    if (!f) return;
    try {
      if (f.size>2000000) throw Error('CSV exceeds 2 MB');
      $('csv').value = new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());
      $('sampleInfo').textContent = '';
    } catch(e) { $('sampleInfo').textContent = e.message; }
  };
  $('measure').onclick = () => {
    try {
      const stats = api.estimate(text,$('csv').value,settings);
      for (const s of stats) {
        const {fields} = controls.find(c=>c.job.line===s.line);
        fields.duration.value = s.duration;
        fields.duration.className = 'measured';
        fields.duration.oninput = ()=>fields.duration.className='';
      }
      $('sampleInfo').className = '';
      $('sampleInfo').textContent = 'Updated the editable runtimes below. '+
        stats.map(s=>'L'+s.line+' · '+s.count+' runs · '+s.p95+'s → '+s.duration+'m').join(' / ');
    } catch(e) {
      $('sampleInfo').className = 'warn';
      $('sampleInfo').textContent = e.message;
    }
  };
  $('ruleError').textContent = '';
  $('selectAll').checked = false;
  $('selectAll').onchange = () => controls.forEach(c=>c.selected.checked=$('selectAll').checked);
  $('unmarked').onclick = () => {
    controls.forEach(c=>c.selected.checked=!c.job.explicit.length);
    $('selectAll').checked = controls.every(c=>c.selected.checked);
  };
  $('bulkApply').onclick = () => {
    if (!$('bulk').reportValidity()) return;
    const chosen = controls.filter(c=>c.selected.checked);
    $('ruleError').textContent = chosen.length?'':'Select jobs first.';
    for (const c of chosen) c.fields.flex.value = $('bulk').value;
  };
  function updatedInput() {
    const changes = [];
    for (const {job,fields} of controls) {
      const values = Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,Number(v.value)]));
      if (fields.duration.className==='measured' || Object.keys(values).some(k=>values[k]!==job[k]))
        changes.push({line:job.line,...values});
    }
    return api.tune(text,changes,settings);
  }
  $('saveInput').onclick = () => {
    if (!$('ruleForm').reportValidity()) return;
    try {
      $('out').value = updatedInput();
      $('out').dataset.file = 'input.cron';
      $('saveTitle').textContent = 'Save input with job rules';
      $('saveInfo').textContent = 'Includes raw commands. Keeps original start times. If defaults were changed, reuse them when loading this file.';
      $('copy').textContent = 'Copy';
      $('save').showModal();
    } catch(err) { $('ruleError').textContent = err.message; }
  };
  $('ruleForm').onsubmit = e => {
    e.preventDefault();
    try {
      const updated = updatedInput();
      if (updated!==text) label = 'Custom schedule';
      text = updated;
      $('rules').close();
      run();
    } catch(err) { $('ruleError').textContent = err.message; }
  };
  $('rules').showModal();
}
