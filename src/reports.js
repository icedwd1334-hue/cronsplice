'use strict';
function createReports(typography='') {
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num=n=>n.toLocaleString('en-US');
  const stamp=t=>new Date(t*1000).toISOString().slice(0,16).replace('T',' ');
  const ref=r=>r.file+':'+r.line;
  const style=`
    .sheet{color:#232a24;font:14px/1.5 var(--ui);overflow-wrap:anywhere}
    .sheet h2{font:400 25px var(--display);letter-spacing:-.6px;margin:0 0 8px}
    .sheet p{margin:7px 0;color:#556157}
    .sheet a{color:#275746}
    .sheet article{background:#fffef9;border:1px solid #d9dad1;border-radius:8px;margin:16px 0;padding:22px 26px}
    .sheet .split{display:grid;grid-template-columns:1.5fr 1fr;gap:34px}
    .sheet .split>div+div{border-left:1px solid #d9dad1;padding-left:28px}
    .sheet .strip{display:grid;grid-template-columns:repeat(4,1fr);margin:22px 0 26px}
    .sheet .strip>div{color:#586159;font-size:13px}
    .sheet .strip>div+div{border-left:1px solid #d9dad1;padding-left:26px}
    .sheet strong{display:block;font:var(--figure-weight) 40px/1.14 var(--figures);color:#212721;letter-spacing:-.03em;margin-top:5px;font-variant-numeric:lining-nums tabular-nums}
    .sheet .meta{font:640 12px/1.6 var(--ui);letter-spacing:1px;text-transform:uppercase;color:#a64021;margin-bottom:6px}
    .sheet .bar{display:grid;grid-template-columns:95px 1fr 90px;gap:10px;align-items:center;margin:15px 0;font-variant-numeric:tabular-nums}
    .sheet .bar b{text-align:right;font-weight:600}
    .sheet .bar div{height:13px;background:#eeeee7}
    .sheet .bar i{display:block;height:100%;border-radius:1px;background:#2e6553}
    .sheet .note{padding:12px 14px;background:#eef2e9;color:#254c40;margin-top:16px}
    .sheet .scrollx{overflow:auto}
    .sheet .map{display:grid;gap:2px;min-width:540px;align-items:center;font:11px var(--ui);color:#435447;text-align:center}
    .sheet .map i{display:block;height:9px;border-radius:1px}
    .sheet .trace{display:flex;gap:2px;height:92px;border-bottom:1px solid #cdcfc7;margin-top:15px;align-items:end;background:linear-gradient(#e9ebe4 1px,transparent 1px) 0 0/100% 50%}
    .sheet .trace a{flex:1;min-width:0;height:100%;display:flex;flex-direction:column;justify-content:end}
    .sheet .trace a:hover,.sheet .trace a:focus-visible{outline:1px solid #897e69;background:#f1ede3}
    .sheet .trace i{display:block;border-radius:0;width:100%}
    .sheet .traceKey{display:flex;align-items:center;gap:7px;font-size:12px;flex-wrap:wrap;color:#576054;margin:8px 0}
    .sheet .traceKey i{width:9px;height:9px;border-radius:1px}
    .sheet .traceKey span{margin-left:auto}
    .sheet summary{cursor:pointer;color:#235745}
    @media(max-width:640px){.sheet .trace{gap:1px}.sheet .traceKey span{width:100%}}
    .sheet table{border-collapse:collapse;width:100%;font-size:13px;white-space:nowrap}
    .sheet th,.sheet td{text-align:left;padding:10px 12px;border-bottom:1px solid #dedfd6;font-variant-numeric:tabular-nums}
    .sheet th{color:#5e665b;background:#eeeee7}
    @media(max-width:800px){.sheet .split{display:block}.sheet .split>div+div{border:0;border-top:1px solid #d9dad1;margin-top:18px;padding:18px 0 0}
    .sheet article{padding:15px}.sheet .strip{grid-template-columns:1fr 1fr;gap:16px 0}.sheet strong{font-size:30px}
    .sheet .strip>div:nth-child(3){border:0;padding:0}.sheet .bar{grid-template-columns:77px 1fr 77px;font-size:12px}}
    @media print{.sheet article{break-inside:avoid}.sheet .scrollx{overflow:visible}.sheet table{white-space:normal}}
  `;
  function page(title,body) {
    return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; font-src data:">'+
      '<title>CronSplice · '+title+'</title><style>'+typography+'body{max-width:1100px;margin:36px auto;padding:0 4%;background:#f6f5ef;color:#202720}h1{font:400 42px var(--display);letter-spacing:-.04em}'+style+
      '</style><body><b style="font:400 24px var(--display);letter-spacing:-.04em">CronSplice</b> &nbsp; / &nbsp; 1.7.1<h1>'+title+'</h1><main class="sheet">'+body+'</main></body></html>';
  }
  const strip=items=>'<div class="strip">'+items.map(([name,n])=>'<div>'+name+'<strong>'+n+'</strong></div>').join('')+'</div>';
  const table=(head,rows)=>'<div class="scrollx"><table><thead><tr>'+head.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  function bars(items) {
    const high=Math.max(1,...items.map(x=>x[1]));
    return items.map(([name,n],i)=>'<div class="bar">'+name+'<div><i style="width:'+100*n/high+'%;background:'+
      ['#a74a2d','#789184','#225443'][i]+'"></i></div><b>'+num(n)+' s</b></div>').join('');
  }
  function jobURL(repository,x) {
    return esc('https://github.com/'+repository+'/actions/runs/'+x.run+'/job/'+x.job);
  }
  function timeline(repository,points,count) {
    const max=Math.max(1,...points.map(p=>p.work+p.wait));
    const label=count===points.length?'Jobs in creation order':'Longest wait per group of '+Math.ceil(count/points.length)+' or fewer jobs';
    return '<div class="trace" role="group" aria-label="Observed job times in creation order">'+points.map(p=>{
      const title=stamp(p.created)+' UTC · wait '+num(p.wait)+' s · execution '+num(p.work)+' s · '+esc(p.result);
      return '<a href="'+jobURL(repository,p)+'" target="_blank" rel="noreferrer" title="'+title+'" aria-label="'+title+'">'+
        '<i style="background:#618675;height:'+100*p.work/max+'%"></i>'+
        '<i style="background:#b74c29;height:'+100*p.wait/max+'%"></i></a>';
    }).join('')+'</div><div class="traceKey"><i style="background:#b74c29"></i>Wait &nbsp; <i style="background:#618675"></i>Execution'+
      '<span>'+label+' · scale 0–'+num(max)+' s · open a job ↗</span></div>';
  }
  function historyBody(r) {
    const o=r.observed;
    let html='<p>'+esc(r.repository)+' · '+stamp(r.first)+' – '+stamp(r.last)+' UTC · '+num(o.runs)+' runs by job creation time</p>'+
      strip([['Jobs observed',num(o.jobs)],['Median wait',num(o.wait.p50)+' s'],['P95 wait',num(o.wait.p95)+' s'],['Failed job time',num(o.failedSeconds)+' s']]);
    if (r.plan) {
      const plan=r.plan;
      html+='<article><div class="meta">YAML plan · full-sample simulation · '+plan.slots+' slots</div><h2>Proposed edits on recorded jobs</h2>'+
        '<p>'+(plan.source?esc(plan.source):'Verify repository and revision before interpreting results.')+' Only unambiguous workflow paths move. Other arrivals stay fixed.</p>'+
        (plan.pools.length?table(['Labels','Jobs moved','Total wait (s)','Longest wait (s)'],plan.pools.map(x=>[x.pool,x.affected+' / '+x.jobs,
          num(x.before.total)+' → '+num(x.after.total),num(x.before.max)+' → '+num(x.after.max)])):'<p>No matching edited workflows. No benefit estimated.</p>')+
        Object.entries(plan.shifts).map(([path,d])=>'<p>'+esc(path)+' · '+d+' min</p>').join('')+
        plan.excluded.map(name=>'<p>Excluded · '+esc(name)+'</p>').join('')+'</article>';
    }
    const b=r.backoff;
    if (b) html+='<article><div class="meta">Backoff simulation · '+num(b.eligible)+' jobs with revision and name</div>'+
      '<h2>'+num(b.skipped)+' jobs skipped · '+num(b.seconds)+' s of execution</h2><p>Skip once after two completed failures of the same job on the same revision, then reset. '+b.failed+' skips were failures. '+b.successes+' successful jobs would be missed.</p>'+
      (b.skipped?'<details><summary>Inspect skipped jobs</summary>'+table(['Job ID','Workflow','Name','Seconds','Outcome'],b.jobs.map(j=>[j.job,j.workflow,j.name,j.work,j.result]))+'</details>':'')+'</article>';
    for (const {pool,observed:v,model:m,timeline:points,review,workflows} of r.pools) {
      const url='https://github.com/'+r.repository+'/actions/runs/'+v.worstRun+'/job/'+v.worstJob;
      html+='<article><div class="meta">Runner labels &nbsp; / &nbsp; '+v.jobs+' jobs</div><h2>'+esc(pool)+'</h2><p>Observed median '+num(v.wait.p50)+' s · P95 '+num(v.wait.p95)+' s · peak '+v.peak+' running · <a rel="noreferrer" target="_blank" href="'+esc(url)+'">Longest wait '+num(v.wait.max)+' s ↗</a></p>';
      html+='<p>'+v.failed+' failed ('+num(v.failedSeconds)+' s) · '+v.cancelled+' cancelled ('+num(v.cancelledSeconds)+' s) · '+num(v.work)+' s total execution</p>';
      if (points.length>1) html+=timeline(r.repository,points,v.jobs);
      if (review.length) html+='<details><summary>Investigate failed and cancelled jobs · longest '+review.length+'</summary>'+
        table(['UTC','Job ID','Workflow','Name','Seconds','Result'],review.map(x=>[stamp(x.created),x.job,x.workflow,x.name||'—',x.work,x.result]))+
        '<p>'+review.map(x=>'<a target="_blank" rel="noreferrer" href="'+jobURL(r.repository,x)+'">Job '+esc(x.job)+' ↗</a>').join(' · ')+'</p></details>';
      if (!m) {html+='<p>Collect at least three distinct runs for replay.</p></article>';continue;}
      const choices=[['Baseline',m.base.total],...(m.moved?[['Staggered',m.moved.total]]:[]),['+1 slot',m.extra.total]];
      const impact=n=>n===0?'unchanged':num(Math.abs(n))+' s '+(n>0?'less':'more')+(m.base.total?' ('+(100*Math.abs(n)/m.base.total).toFixed(1)+'%)':'');
      html+='<hr style="margin:18px 0;border:0;border-top:1px solid #dedfd6"><div class="split"><div><div class="meta">Simulation · cumulative job wait</div>'+
        '<p>'+(m.optimized?'From Optimize':'Reference search · workflow-name order')+'<br>'+m.slots+' baseline slot'+(m.slots===1?'':'s')+' · ±'+m.flex+' min · '+m.testJobs+' test jobs across '+m.testRuns+' runs</p>'+bars(choices)+
        '<div class="note">Staggering &nbsp; '+(m.moved?impact(m.savedByShift):'search cap reached')+'<br>Adding one slot &nbsp; '+impact(m.savedBySlot)+'</div></div>'+
        '<div><div class="meta">Checks &amp; trade-offs</div><p>Trained on '+m.trainRuns+' earlier runs. Held-out jobs actually waited '+num(m.observed.wait.total)+' s combined.</p>'+
        (workflows===1?'<p><b>One workflow.</b> Moving all arrivals together preserves their spacing.</p>':'')+
        '<p>Simulated longest wait · '+num(m.base.max)+' s → '+(m.moved?num(m.moved.max)+' s with staggering':'unavailable')+' / '+num(m.extra.max)+' s with one more slot.</p>'+
        '<p>Execution stays at '+num(m.work)+' s in all three scenarios. Billing impact unknown.</p></div></div>';
      if (m.atPeak) html+='<p>At the observed peak of '+v.peak+' concurrent jobs, simulated wait changes from '+num(m.atPeak.base)+' s to '+(m.atPeak.moved==null?'untested':num(m.atPeak.moved)+' s')+' with staggering. Peak concurrency is only a capacity proxy.</p>';
      if (Object.keys(m.shifts).length) html+='<details><summary>Simulated workflow shifts</summary>'+table(['Workflow','Minutes'],Object.entries(m.shifts))+'</details>';
      html+='</article>';
    }
    if (r.comparison) html+='<h2>Observed periods · P95 wait in seconds</h2>'+table(['Labels','Workflow','Earlier jobs','Later jobs','Earlier','Later','Change','Failures','Execution (s)'],
      r.comparison.map(c=>[c.pool,c.workflow,c.before?.jobs??0,c.after?.jobs??0,c.before?.wait.p95??'—',c.after?.wait.p95??'—',c.p95Delta??'unmatched',
        (c.before?.failed??'—')+' → '+(c.after?.failed??'—'),(c.before?.work??'—')+' → '+(c.after?.work??'—')]));
    return html+'<p>Wait measures job creation to start. Failed or cancelled time warrants investigation. FIFO simulations isolate each label set, start empty and ignore outside demand. Changes are estimates, with no claim of realized savings.</p>';
  }
  const time=(r,c)=>stamp(Date.parse(r.date+'T00:00:00Z')/1000+c.minute*60);
  function markdown(r) {
    const events=r.regressions||r.collisions;
    return ['## CronSplice · schedule review','',r.date+' · '+r.days+' UTC days · limit '+r.limit+' starts/min','',
      (r.regressions?'Base '+r.baselineOver+' → head '+r.over+' minutes over limit. **'+events.length+' new or worse minutes.**':r.over+' minutes over limit.'),
      'Proposed plan · '+r.status+' · '+(r.edits??'—')+' edits · '+(r.nextOver??'unknown')+' minutes over limit.','',
      ...events.slice(0,12).map(c=>'- '+time(r,c)+' UTC · '+c.count+' starts · '+c.rows.map(i=>ref(r.rows[i])).join(', ')),
      '',...r.rows.filter(x=>x.shift).map(x=>'- '+ref(x)+' · '+x.cron+' → '+x.to+' ('+x.zone+')'),
      '','Calendar only. Inspect the HTML report and check dependencies before changing a trigger.','',''].join('\n');
  }
  function calendar(r,events) {
    const hot=new Set(events.map(c=>Math.floor(c.minute/60)));
    let html='<article><h2>Current calendar · UTC</h2><p>Green marks scheduled hours. Rust marks hours containing '+(r.regressions?'new or worse':'over-limit')+' minutes.</p><div class="scrollx"><div class="map" style="grid-template-columns:38px repeat('+r.days+',1fr)"><span>Day</span>';
    for (let d=0;d<r.days;d++) html+='<span>'+time(r,{minute:d*1440}).slice(8,10)+'</span>';
    for (let h=0;h<24;h++) {
      html+='<span>'+String(h).padStart(2,'0')+'</span>';
      for (let d=0;d<r.days;d++) {
        const i=24*d+h;
        html+='<i title="'+time(r,{minute:i*60})+' · '+r.hours[i]+' starts" style="background:'+(hot.has(i)?'#ac4522':r.hours[i]?'#85a894':'#edece5')+'"></i>';
      }
    }
    return html+'</div></div></article>';
  }
  function reviewHTML(r) {
    const events=r.regressions||r.collisions;
    return page(r.suspended?'CronJob review':'Workflow review','<p>'+r.date+' · '+r.days+' UTC days · '+r.limit+' starts/min · '+r.status+'</p>'+
      strip([['Starts',num(r.total)],['Over limit',r.over+' min'],['With plan',(r.nextOver??'—')+' min'],['Edits',r.edits??'—']])+
      (r.regressions?'<p>Base '+r.baselineOver+' → head '+r.over+' minutes above limit. '+events.length+' new or worse.</p>':'')+
      calendar(r,events)+'<article><h2>Planned triggers</h2>'+table(['Source','Zone','Current','Proposed','Starts','Review'],r.rows.map(x=>[ref(x),x.zone+(x.assumed?' (assumed)':''),x.cron,x.to??'—',x.runs,
        [x.locked,x.comment?'comment':'',x.payload?'event payload':''].filter(Boolean).join(', ')||'—']))+'</article>'+
      (r.suspended?'<article><h2>Same-resource policy estimates</h2><p>'+r.suspended.length+' suspended</p>'+table(['CronJob','Policy','Minutes','Impact'],r.rows.map(x=>[x.resource,x.policy,x.duration,x.overlaps+' '+x.impact]))+'</article>':'')+
      '<h2>'+(r.regressions?'New or worse':'Above limit')+' · first 100 minutes</h2>'+
      table(['Time UTC','Starts','Source'],events.slice(0,100).map(c=>[time(r,c),c.count,c.rows.map(i=>ref(r.rows[i])).join(', ')]))+
      '<p>Planned starts only. Check deadlines, comments and event conditions before applying changes.</p>');
  }
  return {style,historyBody,historyHTML:r=>page('Runner history',historyBody(r)),reviewHTML,markdown};
}
if (typeof module!=='undefined') module.exports=createReports(require('./typography'));
