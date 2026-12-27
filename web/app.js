'use strict';

const $ = id => document.getElementById(id);
const num = n => n.toLocaleString('en-US');
const api = createCronSplice();
let text = samples.nightly, label = 'Shared runners · Example';
let settings = {duration:5, flex:0, budget:20000};
let result, worker, start = 0, span = 60;
$('date').value = new Date().toISOString().slice(0,10);

function node(tag, value, css = '') {
  const el = document.createElement(tag);
  el.textContent = value;
  el.className = css;
  return el;
}

function utc(minute) {
  return new Date(Date.parse(result.date+'T00:00:00Z') + minute*60000).toISOString().slice(0,16).replace('T',' ');
}

function invalidate(message,retain=false) {
  worker?.terminate();
  worker = null;
  $('export').disabled = true;
  if (!retain) $('results').hidden = true;
  pending($('results'),retain);
  $('notice').hidden = false;
  $('notice').textContent = message;
}
function run() {
  invalidate('Searching schedules…');
  if (!$('config').reportValidity()) return invalidate('Check the start date and capacity.');
  const config = {...settings, date:$('date').value, days:$('days').value, limit:$('limit').value, pad:$('pad').value,stress:true};
  const body = createCronSplice.toString() + '\nonmessage = ({data}) => {' +
    'try {postMessage(createCronSplice().analyze(...data))}' +
    'catch(e) {postMessage({error:e.message})}}';
  const url = URL.createObjectURL(new Blob([body],{type:'text/javascript'}));
  const current = worker = new Worker(url);
  URL.revokeObjectURL(url);
  current.onerror = () => { if (worker===current) invalidate('Worker failed. Use a browser with local Web Worker support.'); };
  current.onmessage = ({data}) => {
    if (worker !== current) return;
    current.terminate();
    if (data.error) return invalidate(data.error);
    result = data;
    $('notice').hidden = true;
    $('results').hidden = false;
    $('export').disabled = !data.after;
    $('all').checked = !data.edits;
    render();
    arrive($('results'));
    document.querySelector('.panel').classList.add('entering');
    setTimeout(()=>document.querySelector('.panel').classList.remove('entering'),330);
  };
  current.postMessage([text,config]);
}

function render() {
  const {before,after,edits,status,jobs,distance,nodes,budget,days,limit,contributors} = result;
  $('dataset').textContent = label;
  $('peak0').textContent = 'Peak ' + num(before.peak);
  $('peak1').textContent = after ? 'Peak ' + num(after.peak) : 'No plan';
  const items = [
    ['Peak slots',num(before.peak),after && num(after.peak)],
    ['Minutes over limit',num(before.over),after && num(after.over)],
    ['Jobs moved',after ? edits+' of '+jobs.length : '—'],
    ['Total shift',after ? distance+' min' : '—']
  ];
  $('metrics').replaceChildren(...items.map(([key,a,b])=>{
    const tile = node('div',key), value = node('strong',a);
    if (b != null) value.append(node('span','→'),node('b',b));
    tile.append(value);
    return tile;
  }));
  $('status').textContent = {optimal:'Optimal',feasible:'Feasible',infeasible:'Infeasible',unknown:'Unknown'}[status];
  $('status').className = status === 'optimal' ? '' : 'warn';
  $('explain').textContent = {
    optimal:edits ? '' : 'No edits required in this window.',
    feasible:'Fits the limit. Node budget reached before proving minimum edits.',
    infeasible:'No allowed shift combination fits. Review locked jobs, runtime assumptions or capacity.',
    unknown:'No plan found within budget. Increase the node budget under Edit crontab.'
  }[status];
  const inactive = jobs.filter(j=>!j.runs).length;
  $('detail').textContent = num(nodes)+' / '+num(budget)+' nodes · '+days+' days UTC · '+limit+
    ' slots · '+(result.pad ? '+'+result.pad+'m per run · ' : '')+(inactive ? inactive+' jobs with zero starts · ' : '')+
    (contributors.length ? 'First peak '+utc(before.at)+' on '+contributors.map(c=>'L'+c.line).join(', ') : 'No active load');
  setupInspector();
  table();
  jump();
}

function table() {
  $('rows').replaceChildren(...result.jobs.filter(j=>$('all').checked || j.shift).map(j=>{
    const row = node('tr',''), job = node('td','');
    job.title = j.name;
    job.append(node('small','L'+j.line),document.createTextNode(j.name));
    row.append(job,node('td',j.duration+' min'),node('td',j.weight),
      node('td',j.flex ? '±'+j.flex+'m' : 'Locked'));
    for (const field of [j.from, j.to]) {
      const cell = node('td','');
      cell.append(node('code',field ?? '—'));
      row.append(cell);
    }
    const delta = node('td','');
    delta.append(node('span',j.shift ? (j.shift>0?'+':'')+j.shift+'m' : '—',j.shift?'shift':''));
    row.append(delta);
    return row;
  }));
}

function jump() {
  focusMinute = result.before.at;
  start = Math.floor(result.before.at/span)*span;
  plot();
}

function plot() {
  if (!result || $('results').hidden || $('pool').hidden) return;
  const {series, before, after, limit} = result;
  const end = start+span;
  $('prev').disabled = !start;
  $('next').disabled = end >= series.before.length;
  $('stamp').textContent = utc(start).slice(5)+' UTC';
  const reset = () => $('readout').textContent = 'Dashed line = '+num(limit)+' slots   ·   '+
    (span===60?'1 min':span===360?'6 min':'24 min')+' per bar   ·   Click a bar to inspect jobs';
  reset();
  const top = Math.max(before.peak, after?.peak || 0, limit);
  for (const key of ['before','after']) {
    const root = $(key), data = series[key];
    const w = root.clientWidth, h = w > 0 && innerWidth > 820 ? 167 : 135;
    const width = w-40, base = h-26, unit = (base-14)/top;
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    function mark(tag,attrs,content='') {
      const el = document.createElementNS(svg.namespaceURI,tag);
      for (const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);
      el.textContent = content;
      svg.append(el);
    }
    function line(y,color,dash='') {
      mark('line',{x1:0,x2:width,y1:y,y2:y,stroke:color,'stroke-dasharray':dash});
    }
    const font = {fill:'#cedbd4','font-size':12,'font-family':'var(--ui)'};
    for (let i=0; i<=4; i++) {
      line(base-i*unit*top/4,'#36453e');
      mark('text',{x:width*i/4, y:h-6, 'text-anchor':i===4?'end':i?'middle':'start', ...font},
        utc(start+span*i/4).slice(-5));
    }
    if (data) for (let i=0; i<60; i++) {
      const a = start+span*i/60;
      const v = Math.max(...data.subarray(a,a+span/60));
      if (v) mark('rect',{x:i*width/60, y:base-unit*v, width:width/60-1.25,height:unit*v,
        rx:1.4, fill:'currentColor', opacity:key==='before' && v<=limit ? .55 : 1});
    }
    if (data && focusMinute>=start && focusMinute<end) {
      const x = Math.floor((focusMinute-start)*60/span)*width/60;
      mark('rect',{x,y:5,width:width/60,height:base-5,fill:'#ffffff26',stroke:'#ffffff88',rx:2});
    }
    mark('rect',{class:'probe',x:0,y:5,width:width/60,height:base-5,fill:'#ffffff26',visibility:'hidden'});
    line(base-limit*unit,'#e5ece7','4 4');
    mark('text',{...font,x:width+6,y:base-limit*unit+4,fill:'#f2f5fc'},limit);
    svg.onpointermove = e => {
      const bin = Math.floor((e.clientX-svg.getBoundingClientRect().left)*60/width);
      if (bin<0 || bin>=60) {markPlots(-1);return reset();}
      markPlots(bin);
      const a = start+span*bin/60, b = a+span/60;
      const max = d => d ? Math.max(...d.subarray(a,b)) : '—';
      $('readout').textContent = utc(a)+'–'+utc(b).slice(-5)+' UTC · Current '+max(series.before)+
        ' · Proposed '+max(series.after)+' · Limit '+limit;
    };
    svg.onpointerleave = ()=>{markPlots(-1);reset();};
    root.tabIndex=data?0:-1;
    root.setAttribute('role',data?'slider':'img');
    root.setAttribute('aria-label',(key==='before'?'Current':'Proposed')+' load by minute');
    root.setAttribute('aria-valuenow',focusMinute);
    root.setAttribute('aria-valuemin','0');
    root.setAttribute('aria-valuemax',series.before.length-1);
    root.setAttribute('aria-valuetext',utc(focusMinute)+' UTC · '+(data?.[focusMinute]??'—')+' slots');
    root.onkeydown=e=>{
      const next={ArrowRight:focusMinute+1,ArrowLeft:focusMinute-1,Home:start,End:end-1,PageUp:focusMinute-span,PageDown:focusMinute+span}[e.key];
      if (!Number.isInteger(next)) return;
      e.preventDefault();
      inspectAt(Math.max(0,Math.min(series.before.length-1,next)));
    };
    if (data) svg.onclick = e => {
      const bin = Math.floor((e.clientX-svg.getBoundingClientRect().left)*60/width);
      if (bin<0 || bin>=60) return;
      const a = start+span*bin/60;
      focusMinute = a;
      for (let i=a+1; i<a+span/60; i++) if (data[i]>data[focusMinute]) focusMinute = i;
      plot();
    };
    root.replaceChildren(svg);
  }
  drawLanes();
}
$('zoom').onclick = e => {
  if (!e.target.dataset.range) return;
  span = Number(e.target.dataset.range);
  for (const b of $('zoom').children) b.setAttribute('aria-pressed',String(b===e.target));
  start = Math.floor(focusMinute/span)*span;
  plot();
};
$('prev').onclick = () => {start-=span;focusMinute=start;plot();};
$('next').onclick = () => {start+=span;focusMinute=start;plot();};
$('stamp').onclick = jump;
let resizeFrame;
window.addEventListener('resize',()=>{
  cancelAnimationFrame(resizeFrame);
  resizeFrame=requestAnimationFrame(plot);
});
$('all').onchange = table;
$('config').oninput = () => invalidate('Settings changed. Select Replan to refresh the results.',true);
$('config').onsubmit = e => {e.preventDefault();run();};
$('how').onclick = () => $('help').showModal();
for (const b of document.querySelectorAll('[data-tune]')) b.onclick = editRules;
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close();
$('edit').onclick = () => {
  $('error').textContent = '';
  $('source').value = text;
  $('samples').value = '';
  $('file').value = '';
  for (const key of Object.keys(settings)) $(key).value = settings[key];
  $('editor').showModal();
};
$('samples').onchange = e => {
  if (e.target.value) {
    $('source').value = samples[e.target.value];
    $('duration').value = 5;
    $('flex').value = 0;
    $('error').textContent = '';
  }
};
async function loadFile(f) {
  if (!f) return;
  try {
    if (f.size>1000000) throw Error('Input exceeds 1 MB');
    $('source').value = new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());
    $('error').textContent = '';
  } catch(err) { $('error').textContent = err.message; }
}
$('file').onchange = e => loadFile(e.target.files[0]);
$('editor').ondragover = e=>e.preventDefault();
$('editor').ondrop = e=>{ e.preventDefault();loadFile(e.dataTransfer.files[0]); };
$('sourceForm').onsubmit = e => {
  e.preventDefault();
  const next = Object.fromEntries(Object.keys(settings).map(k=>[k,Number($(k).value)]));
  try {api.parse($('source').value,next);}
  catch(err) { $('error').textContent = err.message;return; }
  settings = next;
  text = $('source').value;
  label = text===samples.nightly?'Shared runners · Example':'Custom schedule';
  $('editor').close();
  run();
};
$('export').onclick = () => {
  $('saveTitle').textContent = 'Review proposed crontab';
  $('out').dataset.file = 'proposed.cron';
  $('out').value = result.output;
  $('copy').textContent = 'Copy';
  $('saveInfo').textContent = result.status+' · '+result.edits+' edits. Includes raw commands. Review before use. Browser export uses UTF-8 and LF.';
  $('save').showModal();
};
$('fixture').onclick = () => {
  $('saveTitle').textContent = 'Share a reduced example';
  $('out').dataset.file = 'fixture.cron';
  $('out').value = api.fixture(text,settings);
  $('saveInfo').textContent = 'Original input without commands, names, comments or environment. Timing and resource use remain visible. Review before sharing. Include date, days, capacity, pad and budget separately.';
  $('copy').textContent = 'Copy';
  $('save').showModal();
};
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('out').value); $('copy').textContent = 'Copied'; }
  catch { if ($('out').hidden) $('rawReview').click(); $('out').select(); $('copy').textContent = 'Use Ctrl/Cmd+C'; }
};
$('download').onclick = () => {
  const a = document.createElement('a');
  const raw = $('out').dataset.file.endsWith('.patch') ? downloadText : $('out').value;
  a.href = URL.createObjectURL(new Blob([raw],{type:'text/plain;charset=utf-8'}));
  a.download = $('out').dataset.file;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000);
};
// The workflow view starts first. Initialize the pool on first use.
