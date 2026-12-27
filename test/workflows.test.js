'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const flow = require('../src/workflows');
const verify = require('../scripts/cases');
const snapshots = require('../examples/github/snapshots.json');
const date = '2026-06-01';
const yaml = (name,cron='0 0 * * *',extra='')=>({
  name:name+'.yml',text:"'on':\n  schedule:\n    - cron: '"+cron+"' # timing\n"+extra
});

test('six pinned upstream schedules agree with independent fixture counter',()=>{
  const rows = snapshots.map(s=>verify(s));
  for (const [i,total] of [[1,121],[2,27],[3,3942],[4,40],[5,0],[6,4],[7,40]])
    assert.equal(rows.reduce((v,r)=>v+r[i],0),total);
});

test('ignores cron-like payloads, handles quoted on, simple values and flow mappings',()=>{
  const s = flow.extract([yaml('a'),{name:'b.yaml',text:'on: { schedule: [{ cron: "0 0 * * MON", timezone: UTC }] }\n'},
    {name:'c.yml',text:"on: push\njobs:\n  x:\n    run: |\n      - cron: '0 * * * *'\n"}]);
  assert.equal(s.rules.length,2);
  const r = flow.audit(s,{date});
  assert.equal(r.moved,5);
  assert.equal(r.rows[0].shift,0);
  assert.equal(r.over,5);
});

test('conservative locks on generated files, dotted and bracket schedule reads',()=>{
  for (const guard of ['github.event.schedule',"github['event']['schedule']",'github.event["schedule"]','# DO NOT EDIT']) {
    const locked = yaml('a','0 0 * * *','condition: '+guard+'\n');
    const files=[locked,yaml('b')];
    const s=flow.extract(files);
    assert.ok(s.rules[0].locked,guard);
    const r=flow.audit(s,{date});
    assert.equal(r.rows[0].shift,0);
    assert.doesNotMatch(flow.patch(files,s,r),/a\.yml/);
  }
});

test('rejects ambiguous or unsupported schedules instead of a partial pass',()=>{
  for (const text of ['on: {schedule: [{cron: "0 1 * * *", timezone: Mars/Invalid}]}',
    'on: {schedule: [{cron: "@weekly"}]}','on: {schedule: [{cron: "1 1 1 1 1 1"}]}',
    'on:\n  schedule: &a\n    - cron: &time "0 0 * * *"\n',
    'on: push\non: pull_request\n','on: [push,schedule]','on: {schedule: []}'])
    assert.throws(()=>flow.extract([yaml('ok'),{name:'bad.yml',text}]),/bad.yml/);
  assert.throws(()=>flow.extract([yaml('../outside')]));
  assert.throws(()=>flow.extract([yaml('same'),yaml('same')]));
});

test('patch round-trip with Git preserves quotes, suffix, and missing final newline',t=>{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'cronsplice-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const work = path.join(dir,'.github','workflows');
  fs.mkdirSync(work,{recursive:true});
  const files=[yaml('a'),yaml('b')];
  files[1].text=files[1].text.trimEnd();
  for (const f of files) fs.writeFileSync(path.join(work,f.name),f.text);
  const snapshot=flow.extract(files), r=flow.audit(snapshot,{date});
  const input=flow.patch(files,snapshot,r);
  const git=spawnSync('git',['apply','-'],{cwd:dir,input,encoding:'utf8'});
  assert.equal(git.status,0,git.stderr);
  const patched=files.map(f=>({name:f.name,text:fs.readFileSync(path.join(work,f.name),'utf8')}));
  assert.equal(flow.audit(flow.extract(patched),{date}).over,0);
  assert.match(patched[1].text,/' # timing$/);
});

test('baseline CI accepts existing conflicts but fails on a new or worse minute',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'cronsplice-check-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const base=path.join(root,'base'),next=path.join(root,'next');
  for (const dir of [base,next]) {
    fs.mkdirSync(dir);
    for (const f of [yaml('a'),yaml('b')]) fs.writeFileSync(path.join(dir,f.name),f.text);
  }
  const run=(...args)=>spawnSync(process.execPath,['bin/cronsplice.js','workflows',next,'--days','1','--date',date,...args],{encoding:'utf8'});
  assert.equal(run('--check').status,1);
  assert.equal(run('--baseline',base).status,0);
  fs.writeFileSync(path.join(next,'c.yml'),yaml('c').text);
  const r=run('--baseline',base,'--json');
  assert.equal(r.status,1);
  assert.equal(JSON.parse(r.stdout).regressions[0].count,3);
  assert.equal(run('--check','--patch').status,2);
});
