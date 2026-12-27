'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {analyze,parse,fixture,check} = require('..');
const cfg = {date:'2026-06-01',days:1,limit:1};
const example = s => fs.readFileSync('examples/'+s+'.cron','utf8');

test('shared pool and the cost of one extra minute', () => {
  const r = analyze(example('nightly'),{date:cfg.date});
  assert.equal(r.status,'optimal');
  assert.deepEqual([r.before.peak,r.before.over,r.after.peak,r.after.over,r.edits,r.distance],[8,1176,3,0,3,25]);
  assert.deepEqual(r.jobs.filter(j=>j.shift).map(j=>j.shift),[12,5,8]);
  assert.equal(check(r.output).status,'clear');
  assert.equal(check(r.output,{pad:1}).before.over,672);
  const padded = analyze(example('nightly'),{pad:1});
  assert.equal(check(padded.output,{pad:1}).status,'clear');
});

test('previous day and half-open intervals', () => {
  const r = analyze(example('locked'),{...cfg,limit:3});
  assert.equal(r.status,'infeasible');
  assert.equal(r.output,null);
  assert.deepEqual(r.before,{at:0,over:8,peak:4,excess:8});
  assert.equal(r.series.before[10],0);
  assert.equal(r.series.before[1439],2);
  assert.equal(check('0 0 * * * a\n5 0 * * * b',cfg).status,'clear');
});

test('a job can overlap itself', () => {
  const r = check('* * * * * worker',{...cfg,duration:5});
  assert.deepEqual(r.before,{at:0,over:1440,peak:5,excess:5760});
  assert.equal(r.contributors[0].units,5);
});

test('calendar follows UTC with named ranges, OR, wildcard steps, leap day and Sunday aliases', () => {
  const count = (pattern,date=cfg.date,days=7) =>
    analyze(pattern+' task',{date,days,duration:1}).jobs[0].runs;
  assert.equal(count('*/15 1-3/2 * jun Mon-FRI'),40);
  assert.equal(count('0 1 2 * Mon'),2);
  assert.equal(count('0 1 */2 * Tue'),0);
  assert.equal(count('0 1 * * SUN,0,7'),1);
  assert.equal(count('0 1 29 FEB *','2024-02-27'),1);
  assert.equal(count('0 1 29 FEB *','2026-02-27'),0);
  assert.equal(count('0 0 1 JAN *','2026-12-30'),1);
});

test('moves preserve all minute gaps, whitespace, commands and CRLF', () => {
  const t = 'X=1\r\n# x\r\n0 0 * * * a\r\n# @job flex=10\r\n  */15\t0 * * * echo "$X"  # x\r\n';
  const r = analyze(t,cfg);
  assert.equal(r.output,t.replace('*/15','5,20,35,50'));
  assert.equal(r.jobs[1].runs,4);
  assert.equal(check(r.output,cfg).status,'clear');
});

test('cannot silently wrap across the hour', () => {
  const r = analyze('0,59 * * * * a\n0,59 * * * * b',{...cfg,flex:59,duration:1});
  assert.equal(r.status,'infeasible');
  assert.equal(r.jobs[0].options,1);
});

test('incomplete search distinguishes a witness from no witness', () => {
  const t = '5 0 * * * a\n5 0 * * * b';
  const options = {...cfg,duration:1,flex:1};
  assert.equal(analyze(t,{...options,budget:1}).status,'unknown');
  // The solver can prune equally cheap moves. Give the first reducer
  // a larger distance to travel than a later reducer.
  const alt = '# @job duration=2 flex=2\n0 0 * * * a\n# @job duration=1 flex=3\n1 0 * * * b';
  const r = analyze(alt,{...cfg,budget:2});
  assert.equal(r.status,'feasible');
  assert.equal(r.distance,2);
  assert.equal(analyze(alt,cfg).distance,1);
});

test('fixture recreates load while dropping original text', () => {
  const t = '# private\nTOKEN=private\n# @job name=private weight=4\n0 * * * * private --secret';
  const out = fixture(t,{duration:7,flex:3});
  assert.doesNotMatch(out,/private|TOKEN|secret/);
  assert.deepEqual(check(t,{duration:7}).before,check(out).before);
  assert.equal(parse(out).jobs[0].flex,3);
});

test('reject invalid dialects and metadata with location', () => {
  for (const s of ['@daily run','* * * * *','60 * * * * a','0 24 * * * a',
    '0 1 0 * * a','0 0 * 13 * a','0 0 * * 8 a','5/2 * * * * x','*/0 * * * * x',
    '10-5 * * * * a','* 1 ? * * a','* 1 * * 2#3 a','CRON_TZ=UTC','RANDOM_DELAY=30',
    '# @job time=6\n* * * * * x','# @job duration=0\n* * * * * x','# @job flex=1 flex=2'])
    assert.throws(()=>parse(s),/Line \d/);
  assert.throws(()=>parse('# @job duration=4'),/no schedule/);
  for (const config of [{date:'2026-02-29'},{days:0},{pad:61},{duration:1440,pad:1},{limit:-1},{budget:0}])
    assert.throws(()=>analyze('0 0 * * * a',config));
});

test('wide searches fail clearly but audits still work', () => {
  const t = Array.from({length:12},(_,i)=>'30 1,'+(2+i)+' * * * x').join('\n');
  const opts = {days:31,flex:59};
  assert.throws(()=>analyze(t,opts),/minute profiles/);
  assert.equal(check(t,opts).before.peak,12);
});
