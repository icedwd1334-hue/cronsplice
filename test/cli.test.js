'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
function cli(input,...args) {
  return spawnSync(process.execPath,['bin/cronsplice.js',...args],{input,encoding:'utf8'});
}

test('CLI pipes input and separates raw bytes from diagnostics', () => {
  const input = '0 1 * * * a secret\r\n0 1 * * * b\r\n';
  const r = cli(input,'plan','-','--limit','1','--flex','5','--emit');
  assert.equal(r.status,0);
  assert.match(r.stderr,/OPTIMAL/);
  assert.equal(r.stdout.split('\r\n').length,3);
  assert.equal(cli(r.stdout,'check','-','--limit','1').status,0);
  const audit = cli(input,'check','-','--limit','1','--json');
  assert.equal(audit.status,1);
  assert.equal(JSON.parse(audit.stdout).status,'over');
  assert.doesNotMatch(audit.stdout,/secret/);
  assert.doesNotMatch(cli(input,'fixture','-').stdout,/secret/);
});

test('error and budget exit codes, no partial crontab on failure', () => {
  for (const [args,code] of [
    [['plan','examples/locked.cron','--emit'],1],
    [['check','examples/locked.cron','--emit'],2],
    [['plan','examples/nightly.cron','--days','0'],2],
    [['plan','examples/nightly.cron','--emit','--budget','1'],3],
    [['plan','examples/weekly.cron','--other'],2]
  ]) {
    const r = cli('',...args);
    assert.equal(r.status,code);
    assert.equal(r.stdout,'');
  }
});
