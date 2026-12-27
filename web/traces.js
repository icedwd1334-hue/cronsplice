'use strict';
const traceApi=createHistory(), traceSelect=$('traceSource');
let traceResult,laterTrace,cliPlan,lastSource,traceTicket=0;
const localIndex=String(traces.length);
let optimizedTrace=null;
traceSelect.value='1';
const sheetStyle=document.createElement('style');
sheetStyle.textContent=reports.style;
document.head.append(sheetStyle);
function saveReport(html,file) {
  const anchor=document.createElement('a');
  anchor.href=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
  anchor.download=file;
  anchor.click();
  setTimeout(()=>URL.revokeObjectURL(anchor.href),1000);
}
function clearTrace(message,retain=false) {
  dismissHint();
  $('traceStatus').textContent=message;
  if (!retain) $('traceOutput').replaceChildren();
  pending($('traceOutput'),retain);
  $('traceExport').disabled=true;
}
function selectSlots() {
  for (const b of $('presets').children) b.setAttribute('aria-pressed',String(+b.dataset.slots===+$('slots').value));
}
for (const b of $('presets').children) b.onclick=()=>{
  $('slots').value=b.dataset.slots;
  $('replay').requestSubmit();
};
function drawTrace() {
  const same=lastSource===traceSelect.value;
  const widths=same?[...$('traceOutput').querySelectorAll('.bar i')].map(el=>el.style.width):[];
  const open=same?[...$('traceOutput').querySelectorAll('details[open]')].map(d=>d.querySelector('summary').textContent):[];
  selectSlots();
  clearTrace('');
  try {
    const data=traces[traceSelect.value];
    traceResult=traceApi.analyze(data,{slots:+$('slots').value,flex:+$('shiftMax').value});
    const recent=optimizedTrace?.report;
    if (optimizedTrace?.source===data && recent.slots===+$('slots').value && recent.flex===+$('shiftMax').value) {
      const model=traceResult.pools.find(p=>p.pool===recent.pool).model;
      Object.assign(model,{moved:recent.moved,savedByShift:recent.saved,shifts:recent.shifts,optimized:true,atPeak:null});
    } else optimizedTrace=null;
    $('linkPlan').hidden=!workflowPlan || traceSelect.value!==localIndex;
    if (traceSelect.value==='3') {
      const snapshot=snapshots.find(s=>s.repo===data.repository);
      const plan=cliPlan || workflows.audit(snapshot,{date:'2026-12-01',days:27});
      traceResult.plan=traceApi.replayPlan(data,plan,+$('slots').value);
      traceResult.plan.source=snapshot.repo+' @ '+snapshot.commit.slice(0,8)+' · '+plan.date+' · '+plan.days+' days · '+plan.limit+' starts/min';
    }
    if (!$('linkPlan').hidden && $('withPlan').checked)
      traceResult.plan=traceApi.replayPlan(data,workflowPlan,+$('slots').value);
    if (laterTrace) traceResult.comparison=traceApi.compare(data,laterTrace);
    $('traceOutput').innerHTML=reports.historyBody(traceResult);
    wireHistory(traceResult);
    if (!same) arrive($('traceOutput'));
    for (const d of $('traceOutput').querySelectorAll('details')) d.open=open.includes(d.querySelector('summary').textContent);
    revealBars(widths);
    lastSource=traceSelect.value;
    $('traceExport').disabled=false;
    $('compareTrace').textContent=laterTrace?'Remove comparison':'Compare later period';
  } catch(e) {clearTrace(e.message);}
}
traceSelect.onchange=()=>{traceTicket++;cliPlan=null;laterTrace=null;drawTrace();};
$('openRecorded').onclick=()=>{
  optimizedTrace=null;
  cliPlan=auditResult;
  traceTicket++;
  $('slots').value=sampleSlots;
  if (!$('shiftMax').checkValidity()) $('shiftMax').value=5;
  laterTrace=null;
  traceSelect.value='3';
  switchTab('Traces');
};
$('withPlan').onchange=drawTrace;
$('traceImport').onclick=()=>{$('traceFile').value='';$('traceFile').click();};
$('compareTrace').onclick=()=>{
  if (laterTrace) {laterTrace=null; drawTrace(); return;}
  $('laterFile').value='';$('laterFile').click();
};
for (const id of ['traceFile','laterFile']) $(id).onchange=async e=>{
  const file=e.target.files[0];
  if (!file) return;
  const ticket=++traceTicket;
  try {
    if (file.size>16000000) throw Error('Choose a JSON file under 16 MB');
    const data=JSON.parse(await file.text());
    if (ticket!==traceTicket) return;
    if (id==='traceFile') {
      traceApi.decode(data);
      traces[localIndex]=data;
      if (traceSelect.length===+localIndex) traceSelect.add(new Option('Local snapshot',localIndex));
      traceSelect.value=localIndex;
      $('withPlan').checked=false;
      laterTrace=null;
    } else {
      traceApi.compare(traces[traceSelect.value],data);
      laterTrace=data;
    }
    drawTrace();
  } catch(e) {if(ticket===traceTicket) $('traceStatus').textContent='Import failed. '+e.message;}
};
for (const id of ['slots','shiftMax']) $(id).oninput=()=>{selectSlots();clearTrace('Settings changed. Replay to refresh.',true);};
$('replay').onsubmit=e=>{e.preventDefault();drawTrace();};
$('traceExport').onclick=()=>saveReport(reports.historyHTML(traceResult),'runner-history.html');
