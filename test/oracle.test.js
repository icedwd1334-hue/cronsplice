'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {analyze} = require('..');

// Independent, intentionally slow enumeration of small schedules.
function oracle(jobs, limit) {
  const use = Array(60).fill(0);
  let best = Infinity;
  function place(i, cost) {
    if (i===jobs.length) { best = Math.min(best,cost); return; }
    const {m,d,w,f} = jobs[i];
    for (let delta=-f; delta<=f; delta++) {
      const start = m+delta;
      if (start<0 || start>=60) continue;
      for (let t=start; t<start+d; t++) use[t]+=w;
      if (use.every(n=>n<=limit)) place(i+1,cost+(delta ? 100+Math.abs(delta) : 0));
      for (let t=start; t<start+d; t++) use[t]-=w;
    }
  }
  place(0,0);
  return best;
}

test('1000 deterministic schedules agree with exhaustive enumeration, including 600 waves', () => {
  let state = 137;
  const pick = n => ((state = (Math.imul(1664525,state)+1013904223)>>>0)>>>8)%n;
  let repaired = 0;
  for (let round=0; round<1000; round++) {
    const jobs = Array.from({length:2+pick(4)},()=>round<400 ?
      {m:pick(9),d:1+pick(4),w:1+pick(2),f:pick(4)} :
      {m:0,d:1+pick(5),w:round%2?1:1+pick(2),f:pick(6)});
    const limit = 1+pick(5);
    const source = jobs.map(j=>'# @job duration='+j.d+' weight='+j.w+' flex='+j.f+'\n'+j.m+' 0 * * * run').join('\n');
    const r = analyze(source,{days:1,limit,date:'2026-01-01'});
    const best = oracle(jobs,limit);
    assert.equal(r.status,Number.isFinite(best)?'optimal':'infeasible',source);
    if (r.after) {
      assert.equal(100*r.edits+r.distance,best,source);
      assert.ok(r.after.peak<=limit);
      if (r.edits) repaired++;
    }
  }
  assert.ok(repaired>20);
});
