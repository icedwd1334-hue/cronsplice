'use strict';

const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
const navItems=document.querySelector('.sections');
const header=document.querySelector('header');

function motion(element,frames,ms=220,delay=0) {
  if (!element || reduceMotion.matches || !element.animate) return;
  element.animate(frames,{duration:ms,delay,easing:'cubic-bezier(.2,.72,.2,1)',fill:'backwards'});
}
function arrive(element,delay=0) {
  motion(element,[{opacity:.45,transform:'translateY(5px)'},{opacity:1,transform:'none'}],245,delay);
}
function positionTab() {
  const button=navItems.querySelector('[aria-pressed=true]');
  navItems.style.setProperty('--x',button.offsetLeft+'px');
  navItems.style.setProperty('--w',button.offsetWidth+'px');
}
positionTab();
new ResizeObserver(positionTab).observe(navItems);
addEventListener('resize',positionTab);
navItems.onkeydown=e=>{
  const buttons=[...navItems.querySelectorAll('button')];
  const i=buttons.indexOf(e.target);
  if (i<0 || !['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
  e.preventDefault();
  const next=e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(e.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length;
  buttons[next].focus();
  buttons[next].click();
};

const hint=$('hint');
function dismissHint() {
  hint.hidden=true;
}
function showHint(el,title,detail) {
  hint.replaceChildren(node('b',title),node('span',detail));
  hint.hidden=false;
  const r=el.getBoundingClientRect();
  const left=Math.max(8,Math.min(innerWidth-8-hint.offsetWidth,r.left+(r.width-hint.offsetWidth)/2));
  const high=r.top-hint.offsetHeight-9;
  hint.style.left=left+'px';
  hint.style.top=(high<header.offsetHeight && r.bottom+hint.offsetHeight+10<innerHeight?r.bottom+9:Math.max(5,high))+'px';
}
addEventListener('scroll',()=>{
  header.classList.toggle('scrolled',scrollY>4);
  dismissHint();
},{passive:true,capture:true});
addEventListener('resize',dismissHint);
addEventListener('keydown',e=>{if(e.key==='Escape') dismissHint();});
document.addEventListener('pointerdown',dismissHint);
document.addEventListener('visibilitychange',dismissHint);

// Preserve the page height when inputs change, but never allow stale exports.
function pending(el,value) {
  el.inert=value;
  el.classList.toggle('pending',value);
  el.setAttribute('aria-busy',String(value));
}

function wireHistory(report) {
  const groups=$('traceOutput').querySelectorAll('.trace');
  const pools=report.pools.filter(p=>p.timeline.length>1);
  for (const [k,group] of groups.entries()) {
    const bars=[...group.children], pool=pools[k];
    let current=0;
    function inspect(i) {
      const p=pool.timeline[i];
      showHint(bars[i],new Date(p.created*1000).toISOString().slice(0,19).replace('T',' ')+' UTC',
        'Wait '+num(p.wait)+' s   /   Run '+num(p.work)+' s   /   '+p.result);
    }
    for (const [i,bar] of bars.entries()) {
      bar.tabIndex=i===0?0:-1;
      bar.removeAttribute('title');
      bar.onpointerenter=e=>{if(e.pointerType!=='touch') inspect(i);};
      bar.onfocus=()=>{
        bars[current].tabIndex=-1;
        current=i;
        bar.tabIndex=0;
        if (bar.matches(':focus-visible')) inspect(i);
      };
      bar.onblur=dismissHint;
    }
    group.onpointerleave=dismissHint;
    // A small screen may fit several jobs under one fingertip. Scrub
    // locally first, leaving the GitHub link as an explicit second step.
    const readout=node('div','','touchJob');
    readout.hidden=true;
    group.after(readout);
    if (matchMedia('(pointer: coarse)').matches)
      group.nextElementSibling.nextElementSibling.querySelector('span').textContent='Slide across the chart to inspect a job';
    function pickJob(e) {
      const rect=group.getBoundingClientRect();
      const index=Math.max(0,Math.min(bars.length-1,Math.floor((e.clientX-rect.left)/rect.width*bars.length)));
      const p=pool.timeline[index], source=bars[index];
      if (source.classList.contains('picked')) return;
      group.querySelector('.picked')?.classList.remove('picked');
      source.classList.add('picked');
      const link=node('a','Open job ↗');
      link.href=source.href;
      link.target='_blank';
      link.rel='noreferrer';
      const date=new Date(p.created*1000).toISOString().slice(5,19).replace('T',' ');
      readout.replaceChildren(node('span',date+' UTC · '+p.result),link,
        node('b','Wait '+num(p.wait)+' s   /   Run '+num(p.work)+' s'));
      readout.hidden=false;
    }
    let touching=false;
    group.onpointerdown=e=>{
      touching=e.pointerType==='touch';
      if (!touching) return;
      group.setPointerCapture(e.pointerId);
      pickJob(e);
    };
    group.onpointermove=e=>{if (touching && group.hasPointerCapture(e.pointerId)) pickJob(e);};
    group.onclick=e=>{if(touching && e.detail) e.preventDefault();};
    group.onkeydown=e=>{
      const next={ArrowLeft:current-1,ArrowRight:current+1,Home:0,End:bars.length-1}[e.key];
      if (!Number.isInteger(next)) return;
      e.preventDefault();
      bars[Math.min(bars.length-1,Math.max(0,next))].focus();
    };
  }
}

function revealBars(previous) {
  const bars=document.querySelectorAll('#traceOutput .bar i');
  bars.forEach((el,i)=>{
    const from=previous[i]??'0%';
    if (from!==el.style.width) motion(el,[{width:from},{width:el.style.width}],350,i%3*30);
  });
  if (!previous.length) {
    for (const plot of document.querySelectorAll('#traceOutput .trace'))
      motion(plot,[{clipPath:'inset(0 100% 0 0)'},{clipPath:'inset(0 0% 0 0)'}],400);
  }
}

function markPlots(bin) {
  for (const p of document.querySelectorAll('.plot svg')) {
    const indicator=p.querySelector('.probe');
    if (!indicator) continue;
    indicator.style.visibility=bin<0?'hidden':'visible';
    if (bin>=0) indicator.setAttribute('x',bin*(p.parentElement.clientWidth-40)/60);
  }
}
