'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const preview = require('../src/preview');
const snapshot = require('../examples/github/snapshots.json').find(x => x.repo === 'cli/cli');
const data = require('../examples/history/cli-jobs.json');
const plan = require('../src/workflows').audit(snapshot, {date:'2026-06-01', days:30, limit:1, flex:5});

test('the GitHub CLI example separates calendar collisions from simulated wait', () => {
  assert.deepEqual([plan.over, plan.nextOver, plan.edits], [34, 0, 2]);
  for (const [slots, wait] of [[1, 191], [2, 0]]) {
    assert.deepEqual(preview(snapshot, plan, data, slots), {
      slots, before:wait, after:wait, jobs:35, affected:3, verdict:'No queue time saved'
    });
  }
});

test('never pair a different repository or mixed revisions with the featured audit', () => {
  assert.equal(preview({...snapshot, repo:'someone/else'}, plan, data), null);
  const mixed = structuredClone(data);
  mixed.jobs.at(-1)[10] = 'a'.repeat(40);
  assert.equal(preview(snapshot, plan, mixed), null);
});

test('hide the verdict when the plan is empty, unresolved or only partly replayable', () => {
  for (const change of [{edits:0}, {nextOver:1}, {rows:[...plan.rows, {file:'missing.yml',shift:1}]}]) {
    assert.equal(preview(snapshot, {...plan, ...change}, data), null);
  }
});

test('both README excerpts match the offline demo command', () => {
  const root = path.resolve(__dirname, '..');
  const output = execFileSync(process.execPath, ['bin/cronsplice.js','optimize'], {cwd:root, encoding:'utf8'}).replace(/\r\n/g,'\n');
  const fence = String.fromCharCode(96).repeat(3);
  for (const file of ['README.md', 'README.zh-CN.md']) {
    const body = readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g,'\n');
    const excerpt = body.split(fence+'text\n')[1].split(fence)[0].trim();
    assert.ok(excerpt.length && output.includes(excerpt), file);
  }
});
