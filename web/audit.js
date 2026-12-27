'use strict';

const workflows = createWorkflows(CronYAML,api);
const kube=createKube(CronYAML,api,workflows);
const reports=createReports($('type').textContent);
let isKube=false, kubeLocal, workflowLocal;
const demoFiles=[{name:'mixed.yaml',text:manifest}];
const repo = $('repository');
const choices = snapshots.map(s=>s.repo);
for (const [i,name] of choices.entries()) repo.add(new Option(name,i));
let localSource, selected, auditResult, auditWorker, downloadText;
const pins = new Set();
const auditViews=new Map();
const fields=['firstDay','period','cap','slack'];
let importTicket=0;
function rememberView() {
  auditViews.set(isKube,{source:repo.value,values:fields.map(id=>$(id).value),pins:[...pins],
    all:$('allRules').checked,after:$('proposed').getAttribute('aria-pressed')==='true'});
}
const when = m=>new Date(Date.parse(auditResult.date+'T00:00:00Z')+m*60000).toISOString().slice(0,16).replace('T',' ');
const ref = row=>row.file+':'+row.line;
function switchTab(tab) {
  const active=tab==='Pool', historyMode=tab==='Traces', optimizing=tab==='Optimize';
  $('optimize').hidden=$('myJobs').hidden=$('queueExport').hidden=!optimizing;
  const changed=$('to'+tab).getAttribute('aria-pressed')!=='true';
  dismissHint();
  $('audit').hidden = active || historyMode || optimizing;
  $('pool').hidden = $('poolTools').hidden = !active;
  $('import').hidden = $('review').hidden = active || historyMode || optimizing;
  $('traces').hidden=$('traceImport').hidden=$('traceExport').hidden=!historyMode;
  for (const name of ['Optimize','Audit','Kube','Pool','Traces']) $('to'+name).setAttribute('aria-pressed',String(name===tab));
  positionTab();
  if (changed) {
    window.scrollTo(0,0);
    arrive($(optimizing?'optimize':active?'pool':historyMode?'traces':'audit'));
  }
  if (optimizing) return;
  if (historyMode) { drawTrace(); return; }
  if (active) {
    if (!result) run();
    else if (!$('results').hidden) plot();
    return;
  }
  if (isKube===(tab==='Kube')) return;
  rememberView();
  importTicket++;
  isKube=tab==='Kube';
  localSource=isKube?kubeLocal:workflowLocal;
  repo.replaceChildren();
  if (isKube) repo.add(new Option('Mixed time zones','demo'));
  else for (const [i,name] of choices.entries()) repo.add(new Option(name,i));
  if (localSource) repo.add(new Option('Local selection','local'));
  const saved=auditViews.get(isKube);
  if (saved) repo.value=saved.source;
  fields.forEach((id,i)=>{$(id).value=saved?.values[i]??$(id).defaultValue;});
  $('edits').closest('table').querySelector('th').textContent=isKube?'Manifest / line':'Workflow / line';
  $('auditHeading').textContent=isKube?'CronJob audit':'Workflow audit';
  $('auditKicker').textContent=isKube?'Kubernetes / UTC calendar':'GitHub Actions / UTC';
  $('zoneField').hidden=$('runtimeField').hidden=$('controller').disabled=$('runtime').disabled=!isKube;
  $('scope').textContent=isKube?'Calendar counts intended starts. Policy estimates use the current schedule, a one-day warm-up and fixed runtimes. Annotations override the runtime field.':'Each matching rule counts once per minute. Open Run history to inspect observed waits.';
  choose(saved);
}
for (const tab of ['Optimize','Audit','Kube','Pool','Traces']) $('to'+tab).onclick=()=>switchTab(tab);
function kubeInput(files) {
  return kube.extract(files,{zone:$('controller').value,duration:$('runtime').value});
}

function status(message,retain=false) {
  dismissHint();
  if (!isKube) {
    $('withPlan').checked=false;
    $('linkPlan').hidden=true;
    workflowPlan=null;
  }
  auditWorker?.terminate();
  auditWorker = null;
  $('auditState').textContent = message;
  $('review').disabled = true;
  if (!retain) $('auditReport').hidden=true;
  pending($('auditReport'),retain);
}

function choose(saved) {
  pins.clear();
  for (const i of saved?.pins||[]) pins.add(i);
  const snap = snapshots[repo.value];
  const example=snap?.repo==='cli/cli';
  $('auditHeading').textContent=isKube?'CronJob audit':example?'Will changing cron cut the wait?':'Workflow audit';
  $('auditKicker').textContent=isKube?'Kubernetes / UTC calendar':example?'GitHub Actions / GitHub CLI example':'GitHub Actions / UTC';
  $('commit').hidden = !snap;
  if (snap) {
    $('commit').href='https://github.com/'+snap.repo+'/tree/'+snap.commit+'/.github/workflows';
    $('commit').textContent=snap.commit.slice(0,8)+' ↗';
  }
  audit({saved});
}

function audit({saved,pin}={}) {
  status('Checking schedules…',pin!=null);
  if (!$('filters').checkValidity()) return status('Check the calendar settings before running the audit.');
  const cfg = {date:$('firstDay').value,days:$('period').value,limit:$('cap').value,byRuns:true};
  let original = snapshots[repo.value] || localSource?.snapshot;
  if (isKube) {
    try { original=kubeInput(repo.value==='demo'?demoFiles:localSource.files); }
    catch(e) {return status(e.message);}
    if (!original.rules.length) return status('No active CronJobs. Suspended: '+original.suspended.length);
  }
  if (!original) return status('Import workflow files to start.');
  cfg.zones=original.rules.map(r=>r.zone);
  cfg.github=!isKube;
  selected = {...original,rules:original.rules.map((r,i)=>pins.has(i)?{...r,locked:'user pin'}:r)};
  $('context').textContent = (selected.repo?'Pinned snapshot':repo.value==='demo'?'Example':'Local selection')+' · '+selected.files+' YAML file'+(selected.files===1?'':'s');
  const body = createCronSplice.toString()+'\nonmessage=({data})=>{try{postMessage(createCronSplice().analyze(...data))}catch(e){postMessage({error:e.message})}}';
  const url = URL.createObjectURL(new Blob([body],{type:'text/javascript'}));
  const w = auditWorker = new Worker(url);
  URL.revokeObjectURL(url);
  w.onerror = ()=>{if (auditWorker===w) status('Worker error. Reopen in a modern browser.');};
  w.onmessage = ({data})=>{
    if (w!==auditWorker) return;
    w.terminate();
    if (data.error) return status(data.error);
    try {
      auditResult = (isKube?kube:workflows).report(selected,data);
      if (!isKube && !selected.repo && auditResult.edits) {
        workflowPlan=auditResult;
        if (!$('traces').hidden) drawTrace();
      }
      $('auditState').textContent = '';
      pending($('auditReport'),false);
      $('auditReport').hidden = false;
      $('review').disabled = false;
      $('allRules').checked = saved?.all ?? (isKube || !auditResult.edits || pins.size>0 || pin!=null);
      renderAudit();
      if (saved?.after && auditResult.nextOver===0) renderMap(true);
      if (pin!=null) $('edits').querySelectorAll('input')[pin]?.focus({preventScroll:true});
      else arrive($('auditReport'));
    } catch(e) {status(e.message);}
  };
  try {w.postMessage([workflows.input(selected,$('slack').value),cfg]);}
  catch(e) {status(e.message);}
}
repo.onchange = ()=>{importTicket++;choose();};
$('filters').oninput = ()=>status('Settings changed. Run audit to refresh.',true);
$('filters').onsubmit = e=>{e.preventDefault();audit();};
$('import').onclick = ()=>{ $('workflowFiles').value=''; $('workflowFiles').click(); };
$('workflowFiles').onchange = async e=>{
  const files = Array.from(e.target.files);
  if (!files.length) return;
  const ticket=++importTicket;
  status('Reading local files…');
  try {
    if (files.some(f=>f.size>1000000) || files.reduce((n,f)=>n+f.size,0)>10000000)
      throw Error('Limit: 1 MB per file, 10 MB total.');
    const input = await Promise.all(files.map(async f=>({name:f.name,
      text:new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await f.arrayBuffer())})));
    if (ticket!==importTicket) return;
    const snapshot = isKube?kubeInput(input):workflows.extract(input);
    if (!isKube && !snapshot.rules.length) throw Error('These files contain no on.schedule entries.');
    localSource = {files:input,snapshot};
    if (isKube) kubeLocal=localSource; else workflowLocal=localSource;
    if (!repo.querySelector('option[value="local"]')) repo.add(new Option('Local selection','local'));
    repo.value='local';
    $('firstDay').value=new Date().toISOString().slice(0,10);
    choose();
  } catch(err) {if (ticket===importTicket) status('Import failed. '+err.message+' Select another file or rerun the previous audit.');}
};

let sampleSlots=1;
function paintSample(animate=false) {
  const r=auditResult;
  const data=traces.find(d=>d.repository===selected.repo);
  const preview=data && createPreview(traceApi)(selected,r,data,sampleSlots);
  $('sampleActions').hidden=!preview;
  $('totals').classList.toggle('sample',!!preview);
  if (!preview) return;
  const calendar=node('div','','calendarResult'),queue=node('div','','queueResult');
  const stat=(parent,label,a,b,detail)=>{
    const value=node('strong',a);
    value.append(node('span','→'),node('em',b));
    parent.append(node('span',label),value,node('small',detail));
  };
  stat(calendar,'Minutes over limit',num(r.over),num(r.nextOver),num(r.total)+' starts · '+r.edits+' rule edit'+(r.edits===1?'':'s'));
  stat(queue,'Simulated total wait',num(preview.before)+' s',num(preview.after)+' s',preview.affected+' of '+preview.jobs+' jobs shifted');
  const message=node('div','','sampleMessage');
  message.setAttribute('aria-live','polite');
  message.append(node('b',preview.verdict),node('span','December job history · Same commit'));
  $('totals').replaceChildren(calendar,queue,message);
  for (const b of $('demoSwitch').children) b.setAttribute('aria-pressed',String(+b.dataset.count===sampleSlots));
  if (animate) arrive(queue.querySelector('strong'));
}
for (const button of $('demoSwitch').children) button.onclick=()=>{
  sampleSlots=+button.dataset.count;
  paintSample(true);
};

function renderAudit() {
  const r = auditResult;
  $('policies').hidden=!isKube;
  if (isKube) $('policies').textContent=r.suspended.length+' suspended · Estimated at current runtimes · '+
    (r.rows.filter(x=>x.overlaps).map(x=>x.resource+' / '+x.policy+' · '+num(x.overlaps)+' '+x.impact+' starts').join(' · ')||'No same-resource overlap');
  const items = [['Schedule rules',r.rows.length],['Scheduled starts',num(r.total)],
    ['Minutes above limit',num(r.over),r.nextOver],['Rules to edit',r.edits??'—']];
  $('totals').replaceChildren(...items.map(([label,a,b])=>{
    const el=node('div',''), val=node('strong',a);
    if (b!=null) val.append(node('span','→'),node('em',b));
    el.append(node('span',label),val);
    return el;
  }));
  $('proposed').disabled = r.nextOver===null;
  $('proof').textContent = r.status;
  $('diff').hidden = !!selected.repo || !r.edits;
  paintSample();
  $('pinInfo').textContent = r.edits===null ? (r.status==='unknown'?'Search budget exhausted.':'No allowed moves fit. Review pinned rules, flex or the limit.') :
    r.edits ? num(r.moved)+' of '+num(r.total)+' scheduled starts would move. Check deadlines and dependent workflows before applying.' :
    'No changes needed for this window.';
  const grouped = new Map();
  for (const c of r.collisions) {
    const key=c.rows.join(',');
    if (!grouped.has(key)) grouped.set(key,[]);
    grouped.get(key).push(c);
  }
  $('pairCount').textContent = grouped.size+(grouped.size===1?' group':' groups');
  $('conflicts').replaceChildren();
  for (const group of [...grouped.values()].sort((a,b)=>b.length-a.length)) {
    const item=node('button','','group');
    const first=group[0], title=node('div',when(first.minute).slice(11)+' UTC');
    title.append(node('b',num(group.length)+'×'));
    item.append(title);
    for (const i of first.rows) item.append(node('div',ref(r.rows[i]),'filename'));
    item.append(node('small','First · '+when(first.minute).slice(0,10)));
    const hours=new Set(group.map(c=>Math.floor(c.minute/60)));
    item.hours=hours;
    item.setAttribute('aria-pressed','false');
    item.onpointerenter=()=>previewGroup(item);
    item.onpointerleave=()=>previewGroup(null);
    item.onfocus=()=>previewGroup(item);
    item.onblur=()=>previewGroup(null);
    item.onclick=()=>{
      focusedGroup=focusedGroup===item?null:item;
      renderMap(proposed);
      if (focusedGroup) {
        const cell=mapHours.get(hours.values().next().value);
        moveCursor(hours.values().next().value,false);
        cell.scrollIntoView({block:'nearest',inline:'nearest',behavior:reduceMotion.matches?'instant':'smooth'});
      }
    };
    $('conflicts').append(item);
  }
  if (!grouped.size) $('conflicts').append(node('p','No minute exceeds the selected start limit.'));
  focusedGroup=null;
  inspected=null;
  mapHours.clear();
  renderMap(false);
  renderRules();
}
const mapHours=new Map();
let proposed=false,focusedGroup=null,inspected=null,mapCursor=0;
const compactCalendar=matchMedia('(max-width: 700px)');
let pageStart=-1;
function showWeek(hour,force=false) {
  if (!mapHours.size) return;
  const days=auditResult.days, paged=compactCalendar.matches && days>7;
  const first=paged?Math.floor(hour/(24*7))*7:0;
  if (!force && first===pageStart) return;
  pageStart=first;
  const count=paged?Math.min(7,days-first):days;
  $('week').hidden=!paged;
  $('weekBack').disabled=first===0;
  $('weekNext').disabled=first+count===days;
  $('weekLabel').textContent=when(first*1440).slice(5,10)+' – '+when((first+count-1)*1440).slice(5,10)+' UTC';
  const grid=$('heatmap');
  grid.style.gridTemplateColumns='36px repeat('+count+',minmax(0,1fr))';
  for (const el of grid.querySelectorAll('[data-day]')) {
    const day=+el.dataset.day;
    el.hidden=day<first || day>=first+count;
  }
}
compactCalendar.onchange=()=>showWeek(mapCursor,true);
function turnWeek(direction) {
  const day=Math.min(auditResult.days-1,Math.max(0,Math.floor(mapCursor/24)+7*direction));
  selectHour(null);
  moveCursor(day*24+mapCursor%24,false);
  arrive($('heatmap'));
}
$('weekBack').onclick=()=>turnWeek(-1);
$('weekNext').onclick=()=>turnWeek(1);

function previewGroup(group) {
  const focus=group||focusedGroup;
  for (const [h,cell] of mapHours) cell.classList.toggle('faded',!!focus && !focus.hours.has(h));
}
function resetMap() {
  focusedGroup=null;
  inspected=null;
  renderMap(proposed);
}
$('resetGroup').onclick=resetMap;

function probeHour(hour) {
  const cell=mapHours.get(hour);
  showHint(cell,when(hour*60)+' UTC',cell.dataset.summary);
  for (const item of $('conflicts').querySelectorAll('.group')) item.classList.toggle('linked',item.hours.has(hour));
}
function releaseHour() {
  dismissHint();
  for (const item of $('conflicts').querySelectorAll('.linked')) item.classList.remove('linked');
}
function moveCursor(hour,focus) {
  const cell=mapHours.get(hour);
  if (!cell) return;
  const old=mapHours.get(mapCursor);
  if (old) old.tabIndex=-1;
  mapCursor=hour;
  showWeek(hour);
  cell.tabIndex=0;
  if (focus) cell.focus();
}
function buildMap() {
  const grid=$('heatmap'),days=auditResult.days;
  pageStart=-1;
  const els=[node('span','UTC')];
  for (let d=0;d<days;d++) {
    const label=node('span',when(d*1440).slice(8,10),'dayNo');
    label.dataset.day=d;
    els.push(label);
  }
  for (let h=0;h<24;h++) {
    els.push(node('span',h%4===0?String(h).padStart(2,'0')+':00':''));
    for (let d=0;d<days;d++) {
      const i=24*d+h,cell=node('div','');
      cell.setAttribute('role','button');
      cell.dataset.day=d;
      cell.tabIndex=-1;
      cell.onpointerenter=e=>{if(e.pointerType!=='touch') probeHour(i);};
      cell.onpointerleave=releaseHour;
      cell.onfocus=()=>{moveCursor(i,false);if(cell.matches(':focus-visible')) probeHour(i);};
      cell.onblur=releaseHour;
      cell.onclick=()=>{
        moveCursor(i,false);
        releaseHour();
        selectHour(inspected===i?null:i);
        if (compactCalendar.matches && inspected!==null)
          $('hourDetail').scrollIntoView({block:'nearest',behavior:reduceMotion.matches?'instant':'smooth'});
      };
      mapHours.set(i,cell);
      els.push(cell);
    }
  }
  grid.replaceChildren(...els);
  grid.onkeydown=e=>{
    const i=mapCursor;
    if (e.key==='Escape') {resetMap();releaseHour();return;}
    if (e.key==='Enter'||e.key===' ') {e.preventDefault();mapHours.get(i).click();return;}
    const next={ArrowRight:i+24,ArrowLeft:i-24,ArrowUp:i%24===0?i:i-1,ArrowDown:i%24===23?i:i+1,
      Home:i%24,End:(days-1)*24+i%24}[e.key];
    if (Number.isInteger(next)) {e.preventDefault();moveCursor(next,true);}
  };
  const first=auditResult.collisions[0];
  moveCursor(first && first.minute<7*1440?Math.floor(first.minute/60):0,false);
}
function renderMap(after) {
  releaseHour();
  const changed=after!==proposed;
  proposed=after;
  $('original').setAttribute('aria-pressed',String(!after));
  $('proposed').setAttribute('aria-pressed',String(after));
  $('legendKey').lastChild.textContent=after?' Resolved':' Above limit';
  $('conflictTitle').textContent=after?'Resolved conflicts':'Conflicting rules';
  $('resetGroup').hidden=!focusedGroup;
  $('pairCount').hidden=!!focusedGroup;
  $('heatmap').classList.toggle('after',after);
  for (const item of $('conflicts').querySelectorAll('.group')) item.setAttribute('aria-pressed',String(item===focusedGroup));
  const r=auditResult, bad=new Set(r.collisions.map(c=>Math.floor(c.minute/60)));
  if (!mapHours.size) buildMap();
  for (const [i,cell] of mapHours) {
    const count=(after?r.proposedHours:r.hours)[i];
    cell.className=bad.has(i)?(after?'resolved':'hot'):count>3?'dense':count?'busy':'empty';
    const summary=num(count)+(count===1?' start':' starts')+(bad.has(i)?(after?' · resolved':' · above limit'):'');
    cell.dataset.summary=summary;
    cell.setAttribute('aria-label',when(i*60)+' UTC · '+summary);
    if (changed && bad.size<=100 && bad.has(i))
      motion(cell,[{transform:'scaleY(.5)'},{transform:'scaleY(1)'}],225,Math.floor(i/24)*3);
  }
  previewGroup(null);
  $('cellLabel').textContent=focusedGroup?focusedGroup.hours.size+' hours selected':'Select an hour to inspect';
  selectHour(inspected);
}
function selectHour(hour) {
  const detail=$('hourDetail');
  inspected=hour;
  for (const [i,cell] of mapHours) cell.setAttribute('aria-pressed',String(i===hour));
  detail.hidden=hour==null;
  if (detail.hidden) return;
  const entries=[],date=when(hour*60).slice(0,10),start=hour%24*60;
  for (const row of auditResult.rows) {
    const cron=proposed?row.to:row.cron;
    const job=api.parse(cron+' :').jobs[0];
    for (const t of api.schedule(job,Date.parse(date+'T00:00:00Z'),1,row.zone,!isKube))
      if (t>=start && t<start+60) entries.push(when(hour*60+t-start).slice(-5)+'   '+ref(row));
  }
  const close=node('button','×');
  close.setAttribute('aria-label','Close hour details');
  close.onclick=()=>{selectHour(null);moveCursor(hour,true);};
  detail.replaceChildren(close,node('b',date+' · '+String(hour%24).padStart(2,'0')+':00 UTC · '+(proposed?'Proposed':'Current')),
    ...entries.sort().map(value=>node('div',value)));
  if (!entries.length) detail.append(node('div','No scheduled starts in this hour.'));
  detail.scrollTop=0;
  arrive(detail);
}
$('original').onclick=()=>renderMap(false);
$('proposed').onclick=()=>renderMap(true);
$('allRules').onchange=renderRules;
function renderRules() {
  const rows=auditResult.rows;
  $('edits').replaceChildren();
  rows.forEach((r,i)=>{
    if (!$('allRules').checked && !r.shift) return;
    const tr=node('tr',''), name=node('td','');
    const source=node(selected.repo?'a':'span',ref(r));
    if (selected.repo) {
      source.href='https://github.com/'+selected.repo+'/blob/'+selected.commit+'/.github/workflows/'+r.file+'#L'+r.line;
      source.target='_blank';source.rel='noreferrer';
    }
    name.append(source);
    if (isKube || r.zone!=='UTC') name.append(node('div',(r.resource?r.resource+' · ':'')+r.zone+(r.assumed?' (assumed)':''),'zone'));
    const from=node('td',''),to=node('td','');
    from.append(node('code',r.cron));to.append(node('code',r.to??'—'));
    if (r.shift) to.append(node('small',(r.shift>0?' +':' ')+r.shift+'m'));
    const review = [r.locked,r.policy?r.policy+' · '+r.duration+'m':'',r.comment?'Time comment':'',r.payload?'Event payload':''].filter(Boolean).join(' · ') || '—';
    const pin=node('td',''), box=document.createElement('input');
    box.type='checkbox'; box.checked=!!r.locked;box.disabled=!!r.locked && !pins.has(i);
    box.setAttribute('aria-label','Pin '+ref(r));
    box.onchange=()=>{if(box.checked) pins.add(i); else pins.delete(i);audit({pin:i});};
    pin.append(box);
    tr.append(name,from,to,node('td',r.runs),node('td',review),pin);
    for (const [j,text] of ['Source','Current','Proposed','Starts','Review','Pin'].entries())
      tr.cells[j].dataset.label=text;
    $('edits').append(tr);
  });
}
function shareAudit(diff) {
  const r=auditResult;
  try {
    const review = ['# Workflow schedule review','',selected.repo?selected.repo+' @ '+selected.commit:'Local workflows',
      r.date+' · '+r.days+' days UTC · '+r.limit+' starts/min · ±'+$('slack').value+' min',
      r.status+' · '+r.over+' → '+(r.nextOver??'unresolved')+' minutes above limit',
      'Scheduled starts only. Actual execution and capacity are unknown.','',
      ...r.rows.map(x=>'- '+ref(x)+'  '+x.cron+' → '+(x.to||'—')+'  '+x.zone+'  '+(x.locked||'')+
        (x.comment?' [review comment]':'')+(x.payload?' [review event payload]':''))];
    downloadText=diff?(isKube?kube:workflows).patch(repo.value==='demo'?demoFiles:localSource.files,selected,r):
      (isKube?reports.markdown(r)+r.rows.map(x=>x.resource+' · '+x.zone+' · '+x.overlaps+' '+x.impact).join('\n'):review.join('\n')+'\n');
    $('out').value=downloadText;
    $('out').dataset.file=diff?'schedules.patch':'schedule-review.md';
    $('saveTitle').textContent=diff?'Review YAML patch':'Schedule review';
    $('saveInfo').textContent=diff?'Includes surrounding source lines. Review time comments and dependencies. Apply only after git apply --check.':'Filenames and schedule times are visible. Check before sharing.';
    $('download').textContent='Download';
    $('copy').textContent='Copy';
    $('save').showModal();
  } catch(e) {status(e.message);}
}
$('diff').onclick=()=>shareAudit(true);
$('htmlAudit').onclick=()=>saveReport(reports.reviewHTML(auditResult),'schedule-review.html');
$('review').onclick=()=>shareAudit(false);
let workflowPlan=null;
repo.value=String(choices.indexOf('pypa/pip'));
choose();
