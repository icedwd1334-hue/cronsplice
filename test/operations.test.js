'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {spawnSync} = require('node:child_process');
const api = require('..');
const plain = fs.readFileSync('examples/plain.cron','utf8');
const csv = fs.readFileSync('examples/runtimes.csv','utf8');
const config = {date:'2026-06-01',days:1,limit:3,flex:45};

test('release regression: hourly waves no longer exhaust the default budget',()=>{
  for (const n of [8,12,20,30,31]) {
    const input = '0 * * * * runner\n'.repeat(n);
    const plan = api.analyze(input,config);
    if (n===31) {
      assert.equal(plan.status,'infeasible');
      assert.equal(plan.output,null);
    } else {
      assert.equal(plan.status,'optimal');
      assert.equal(plan.edits,n-3);
      assert.equal(plan.distance,Array.from({length:n},(_,i)=>5*Math.floor(i/3)).reduce((a,b)=>a+b));
      assert.equal(api.check(plan.output,config).status,'clear');
    }
  }
});

test('identical rows share profiles without sharing decisions',()=>{
  const r = api.analyze(plain.repeat(4),{days:31,limit:4,flex:59});
  assert.equal(r.status,'optimal');
  assert.equal(r.edits,28);
  assert.equal(r.after.peak,4);
});

test('report overload under a fixed plan, not a fresh optimization',()=>{
  const source = fs.readFileSync('examples/nightly.cron','utf8');
  const opts = {date:config.date, stress:true};
  const r = api.analyze(source,opts);
  assert.deepEqual(r.stress.failure,{pad:1,at:8,peak:5,lines:[5,11,13],over:672,excess:1008});
  assert.deepEqual(r.stress,api.check(r.output,opts).stress);
  assert.equal(api.check(source,opts).stress,null);
  assert.equal(api.analyze(source,{...opts,pad:1}).after.over,0);
});

test('stress boundary agrees with a linear scan across carry-in and caps',()=>{
  for (const duration of [1,5,18,28,35,1439,1440]) {
    const source = duration>100 ? '0 0 * * * a' : '50 23 * * * a\n25 0 * * * b';
    const opts = {...config,limit:1,duration};
    const {stress} = api.check(source,{...opts,stress:true});
    assert.equal(stress.ceiling,Math.min(60,1440-duration));
    for (let pad=0;pad<=stress.ceiling;pad++)
      assert.equal(api.check(source,{...opts,pad}).status,pad<=stress.safePad?'clear':'over');
  }
});

test('collision lanes match aggregate minute loads on both sides',()=>{
  const source = '# @job duration=80\n40 23 * * * a\n# @job duration=10 flex=50\n0 0 * * * b';
  const r = api.analyze(source,{...config,limit:1,days:2});
  // First run carries until 01:00. Moving only the second job cannot fit.
  assert.equal(r.edits,2);
  for (const start of [0,60,1421,1440,1495]) {
    const lanes = api.inspect(source,r,start,60);
    for (const key of ['before','after']) for (let t=0;t<60;t++)
      assert.equal(lanes.reduce((sum,row)=>sum+row[key][t],0),r.series[key][start+t]);
  }
});

test('runtime estimates use nearest rank and unique exact labels',()=>{
  const estimates = api.estimate(plain,csv);
  assert.deepEqual(estimates[0],{line:1,count:20,p95:91,duration:2});
  assert.equal(estimates.length,3);
  const updated = api.tune(plain,estimates);
  assert.match(updated,/^# @job duration=2\n0 /);
  const r = api.analyze(updated,config);
  assert.equal(r.status,'optimal');
  assert.equal(r.distance,18);
  assert.equal(r.assumptions.defaultRuntime,5);
  assert.equal(r.assumptions.locked,0);
  assert.equal(api.check(r.output,config).status,'clear');
  assert.throws(()=>api.estimate(plain+plain,csv),/ambiguous/);
  for (const invalid of ['other,5','billing,0','billing,-1','billing,86401','billing,NaN','billing,1,3','billing'])
    assert.throws(()=>api.estimate(plain,'job,seconds\n'+invalid),/CSV row 2/);
});

test('rule editing preserves unrelated comments, blank lines, commands and labels',()=>{
  const t = '# @job name=first flex=0\r\n# notes\r\n  0 * * * * echo "$x"\r\n0 * * * * b\r\n';
  const next = api.tune(t,[{line:3,duration:3},{line:4,flex:12}]);
  assert.equal(next,'# @job name=first duration=3 flex=0\r\n# notes\r\n  0 * * * * echo "$x"\r\n# @job flex=12\r\n0 * * * * b\r\n');
  assert.throws(()=>api.tune(t,[{line:3,flex:80}]));
  assert.throws(()=>api.tune(t,[{line:2,duration:3}]));
});

test('calibrate pipes into plan without sample data on stdout',()=>{
  const run = (args,input)=>spawnSync(process.execPath,['bin/cronsplice.js',...args],{input,encoding:'utf8'});
  const calibrated = run(['calibrate','-','--samples','examples/runtimes.csv'],plain);
  assert.equal(calibrated.status,0);
  assert.match(calibrated.stderr,/n=20/);
  assert.doesNotMatch(calibrated.stdout,/p95/);
  const plan = run(['plan','-','--flex','15','--stress','--json'],calibrated.stdout);
  assert.equal(plan.status,0);
  assert.equal(JSON.parse(plan.stdout).stress.failure.pad,1);
  const error = run(['calibrate','-','--samples','examples/runtimes.csv'],plain+plain);
  assert.equal(error.status,2);
  assert.equal(error.stdout,'');
});
