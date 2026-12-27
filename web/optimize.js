'use strict';
(()=>{
  const opt=createOptimizer(traceApi);
  const pinned=new Set();
  const dataSelect=$('optData'), pool=$('optPool'), body=$('queueBody');
  let metric="total",source,slots=1,report,worker,filter=0,shown=5,ticket=0;
  const signed=n=>(n>0?'+':'')+n;
  const sec=n=>num(n)+' s';
  const duration=n=>n<60?sec(n):num(Math.floor(n/60))+'m '+String(n%60).padStart(2,'0')+'s';
  const phrase=n=>n===1?'1 slot':n+' slots';
  function toggle(group,i) {
    for (const b of $(group).children) b.setAttribute('aria-pressed',String(b===groupChild(group,i)));
  }
  function groupChild(group,i) {return $(group).children[i];}
  function changeData() {
    ticket++;
    source=traces[dataSelect.value];
    const counts=new Map();
    for (const job of source.jobs) counts.set(job[3],(counts.get(job[3])||0)+1);
    pool.replaceChildren(...[...counts].sort((a,b)=>b[1]-a[1]).map(([k,n])=>new Option(k+' · '+n,k)));
    $('optPoolLabel').hidden=counts.size===1;
    pinned.clear(); filter=0; metric='total'; toggle('qMetric',0);
    refresh(true);
  }
  function fail(message) {
    body.hidden=true;
    $('queueExport').disabled=true;
    $('queueStatus').textContent=message;
  }
  function refresh(clean=false) {
    worker?.terminate();
    $('queueExport').disabled=true;
    if (clean) body.hidden=true;
    $('queueStatus').textContent='Comparing workflow offsets…';
    pending(body,true);
    const code=createHistory.toString()+'\n'+createOptimizer.toString()+
      '\nonmessage=({data})=>{try{postMessage(createOptimizer(createHistory()).optimize(...data))}catch(e){postMessage({error:e.message})}}';
    const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
    const active=worker=new Worker(url);
    URL.revokeObjectURL(url);
    active.onerror=()=>{if (active===worker) fail('Replay worker failed. Try a browser with local Web Worker support.');};
    active.onmessage=({data})=>{
      if (worker!==active) return;
      active.terminate();
      if (data.error) return fail(data.error);
      report=data;
      if (!lastSource && source===traces[1] && slots===1 && report.flex===5)
        optimizedTrace={source,report};
      renderQueue();
      $('queueStatus').textContent=data.bounded?'Search budget reached. Try fewer minutes of flex or pin more workflows.':'';
      body.hidden=false;
      pending(body,false);
      $('queueExport').disabled=false;
    };
    active.postMessage([source,{slots,flex:+$('optFlex').value,edits:+$('optEdits').value,pool:pool.value,locked:[...pinned]}]);
  }
  function paintMetric() {
    const r=report, count=Object.keys(r.shifts).length;
    const saved=r.base[metric]-r.moved[metric],more=saved<0;
    const title=metric==='total'?'Total wait':'Longest wait';
    $('qLabel').textContent=title+(more?' increase':' reduction')+' · Simulated';
    $('qRate').textContent=!saved?'0 s':!r.base[metric]?sec(Math.abs(saved)):(100*Math.abs(saved)/r.base[metric]).toFixed(1)+'%';
    $('qHero').classList.toggle('regress',more);
    $('qGain').textContent=saved?duration(Math.abs(saved))+(more?' added':' saved')+' · '+count+' '+(count===1?'shift':'shifts'):
      (!r.base.total?'No queue at this capacity':r.extra[metric]<r.base[metric]?'Compare an extra slot':'Same wait at this capacity');
    const prev=[...$('qBars').querySelectorAll('i')].map(el=>el.style.width);
    const max=Math.max(1,r.base[metric],r.moved[metric],r.extra[metric]);
    $('qBars').replaceChildren(...[['Current',r.base],['Staggered',r.moved],['+1 slot',r.extra]].map(([name,s],i)=>{
      const row=node('div',''),track=node('div','','qTrack'),bar=node('i','');
      bar.style.width=100*s[metric]/max+'%';
      motion(bar,[{width:prev[i]||'0%'},{width:bar.style.width}],460,i*35);
      track.append(bar);
      row.append(node('span',name),track,node('b',num(s[metric])));
      return row;
    }));
    arrive($('qRate'));
  }
  for (const [i,b] of [...$('qMetric').children].entries()) b.onclick=()=>{
    metric=i?'max':'total';toggle('qMetric',i);paintMetric();
  };
  function renderQueue() {
    const r=report,more=r.saved<0;
    paintMetric();
    $('qCaption').replaceChildren(node('span',r.repository+'  /  '+r.pool),node('span',r.testJobs+' held-out jobs · '+phrase(slots)+' · Recorded total '+sec(r.observed)));
    const stats=[['Longest wait',r.base.max,r.moved.max],['P95 wait',r.base.p95,r.moved.p95],['Jobs waiting less',r.better],r.worse?['Jobs waiting longer',r.worse]:['Jobs unchanged',r.unchanged]];
    $('qStats').replaceChildren(...stats.map(([label,a,b])=>{
      const cell=node('div',''), v=node('strong',b===undefined?num(a):sec(a));
      if (b!==undefined) v.append(node('span',' → '),node('em',sec(b),b>a?'bad':''));
      if (label==='Jobs waiting longer' && a) v.classList.add('bad');
      cell.append(node('span',label),v);
      return cell;
    }));
    $('qAdvice').textContent=r.warning?'Longest wait increased. Review slower jobs before merging.':
      more?'This plan performed worse on later runs. Keep current timing.':
      r.worse?'Some jobs wait longer. Select Slower to inspect them.':
      r.saved?'Tested '+num(r.checked)+' offsets on '+num(r.trainRuns)+' earlier runs.':
      !r.base.total?'There is no simulated wait to remove.':
      !r.flex?'Flex is zero. Increase it to allow timing changes.':
      pinned.size===r.names.length?'All workflows are pinned. Clear pins to search.':
      r.names.length===1?'One workflow moves as a unit. Its jobs still overlap.':'No saving on later runs with these settings.';
    $('pinClear').disabled=!pinned.size;
    const rules=$('qRules'), focus=document.activeElement?.dataset.rule, top=rules.scrollTop;
    const order=[...Object.keys(r.shifts),...r.names.filter(n=>!Object.hasOwn(r.shifts,n))];
    rules.replaceChildren(...order.map(name=>{
      const d=Object.hasOwn(r.shifts,name)?r.shifts[name]:0;
      const row=node('div','',d?'changed':'');
      const pin=node('button',pinned.has(name)?'Pinned':'Pin');
      pin.dataset.rule=name;
      pin.setAttribute('aria-label','Pin '+name);
      pin.setAttribute('aria-pressed',String(pinned.has(name)));
      pin.onclick=()=>{if (!pinned.delete(name)) pinned.add(name); refresh();};
      row.append(node('span',name.replace(/^\.github\/workflows\//,'')),node('b',d?signed(d)+' min':'Keep'),pin);
      return row;
    }));
    rules.scrollTop=top;
    if (focus) requestAnimationFrame(()=>[...rules.querySelectorAll('button')].find(b=>b.dataset.rule===focus)?.focus({preventScroll:true}));
    $('qTrace').textContent='Trained on '+num(r.trainJobs)+' jobs from '+r.trainRuns+' runs. Tested on '+r.testJobs+' jobs from '+r.testRuns+' later runs. Recorded cumulative wait for those jobs was '+sec(r.observed)+'.';
    shown=5;
    renderJobs();
    arrive($('qStats'));
  }
  function renderJobs() {
    toggle('qFilter',filter);
    const r=report, rows=r.changes.filter(j=>filter===2 || (filter===1?j.saved<0:j.saved!==0));
    $('qJobsInfo').textContent=num(rows.length)+' of '+num(r.testJobs)+' test jobs · Sorted by size of change';
    const list=$('qList');
    list.replaceChildren(...rows.slice(0,shown).map(j=>{
      const a=node('a','');
      a.href='https://github.com/'+r.repository+'/actions/runs/'+j.run+'/job/'+j.job;
      a.target='_blank'; a.rel='noreferrer';
      const time=new Date(j.created*1000).toISOString().slice(5,16).replace('T',' ');
      const name=node('span',j.workflow.replace(/^\.github\/workflows\//,''));
      name.append(node('small',time+' UTC · #'+j.job));
      a.append(name,node('b',sec(j.before)+' → '+sec(j.after),j.saved<0?'bad':''),node('span','↗'));
      const inspect=()=>showHint(a,j.saved?duration(Math.abs(j.saved))+(j.saved>0?' less waiting':' more waiting'):'Same wait',
        'Simulated wait · '+sec(j.before)+' → '+sec(j.after)+'   /   Open GitHub job ↗');
      a.onpointerenter=inspect;
      a.onfocus=inspect;
      a.onpointerleave=dismissHint;
      a.onblur=dismissHint;
      return a;
    }));
    if (!rows.length) list.append(node('p',filter===1?'No job waited longer in this replay.':'All test jobs kept the same wait. Try another slot count or source.','qEmpty'));
    $('qMore').hidden=shown>=rows.length && shown<=5;
    $('qMore').textContent=shown>=rows.length?'Show fewer ↑':'Show more ↓';
  }
  for (const [i,b] of [...$('qFilter').children].entries()) b.onclick=()=>{filter=i;shown=5;renderJobs();};
  $('qMore').onclick=()=>{shown=$('qMore').textContent.includes('fewer')?5:shown+10;renderJobs();};
  for (const [i,b] of [...$('optSlots').children].entries()) b.onclick=()=>{
    if (slots===+b.textContent) return;
    slots=+b.textContent;toggle('optSlots',i);refresh();
  };
  pool.onchange=()=>{pinned.clear();filter=0;refresh(true);};
  $('optFlex').onchange=$('optEdits').onchange=()=>refresh();
  $('pinClear').onclick=()=>{pinned.clear();refresh();};
  dataSelect.onchange=changeData;
  $('optReset').onclick=()=>{
    slots=1;toggle('optSlots',0);$('optEdits').value='3';$('optFlex').value='5';changeData();
  };
  $('myJobs').onclick=()=>$('useData').showModal();
  $('goYaml').onclick=()=>{$('useData').close(); switchTab('Audit'); $('import').click();};
  $('optFile').onclick=()=>{$('optUpload').value='';$('optUpload').click();};
  $('optUpload').onchange=async e=>{
    const file=e.target.files[0]; if (!file) return;
    const id=++ticket;
    $('useData').close();
    try {
      if (file.size>16000000) throw Error('Maximum size is 16 MB.');
      const data=JSON.parse(await file.text());
      if (ticket!==id) return;
      traceApi.decode(data);
      if (!dataSelect.querySelector('[value="local"]')) dataSelect.add(new Option('Local snapshot','local'));
      traces.local=data;
      dataSelect.value='local';
      changeData();
    } catch(err) {
      if (ticket===id) {
        worker?.terminate(); worker=null;
        fail('Import failed. '+err.message+' Choose a new file or reset.');
      }
    }
  };
  $('qHistory').onclick=()=>{
    traceTicket++; cliPlan=null; laterTrace=null;
    $('withPlan').checked=false;
    if (dataSelect.value==='local') {
      traces[localIndex]=source;
      if (traceSelect.length===+localIndex) traceSelect.add(new Option('Local snapshot',localIndex));
      traceSelect.value=localIndex;
    } else traceSelect.value=dataSelect.value;
    $('slots').value=slots;$('shiftMax').value=$('optFlex').value;
    optimizedTrace={source,report};
    switchTab('Traces');
  };
  $('queueExport').onclick=()=>{
    const r=report;
    const card=$('reviewCard');
    card.replaceChildren(node('div',r.repository+'  /  '+r.pool,'reviewSource'));
    const grid=node('div','','reviewGrid');
    for (const [name,a,b] of [['Total wait',r.base.total,r.moved.total],['Longest wait',r.base.max,r.moved.max]]) {
      const cell=node('div','');
      cell.append(node('span',name),node('strong',sec(a)+' → '+sec(b)));
      grid.append(cell);
    }
    card.append(grid);
    for (const [name,d] of Object.entries(r.shifts)) {
      const row=node('div','','reviewLine');
      row.append(node('span',name),node('b',signed(d)+' min'));
      card.append(row);
    }
    card.append(node('p',r.better+' shorter waits  ·  '+r.unchanged+' unchanged  ·  '+(r.worse?r.worse+' longer':'No additional waits')));
    card.append(node('small','Simulated on '+r.testJobs+' held-out jobs with '+phrase(r.slots)+'. Verify deadlines and trigger syntax before applying changes.'));
    if(r.bounded) card.append(node('p','Partial search. Budget reached.','bad'));
    $('rawReview').hidden=card.hidden=false;
    $('out').hidden=true;
    $('saveTitle').textContent='Queue review';
    $('saveInfo').textContent='Markdown for a pull request. Check private workflow names before sharing.';
    $('out').value=opt.report(report);$('out').dataset.file='queue-review.md';
    $('download').textContent='Download';$('copy').textContent='Copy';$('save').showModal();
  };
  $('rawReview').onclick=()=>{
    const raw=$('out').hidden;
    $('reviewCard').hidden=raw; $('out').hidden=!raw;
    $('rawReview').textContent=raw?'Preview':'Markdown';
  };
  $('save').addEventListener('close',()=>{
    $('rawReview').hidden=$('reviewCard').hidden=true;
    $('rawReview').textContent='Markdown';
    $('out').hidden=false;
  });
  changeData();
})();
