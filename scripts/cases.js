'use strict';
// No network access. An optional local workflow directory can be compared
// with the schedule metadata of a particular upstream commit.
const assert = require('node:assert/strict');
const snapshots = require('../examples/github/snapshots.json');
const flows = require('../src/workflows');
const {readWorkflows} = require('../bin/workflows');
const expected = {
  'cli/cli':[2315,34,2,34],
  'pypa/pip':[45,5,1,5],
  'fastapi/fastapi':[1480,1,1,1],
  'curl/curl':[38,0,0,0],
  'psf/requests':[34,0,0,0],
  'astral-sh/uv':[30,0,0,0]
};

// Independent counter deliberately limited to the observed June fixtures.
// No calls to the planner's date matcher or load-vector implementation.
function count(expressions) {
  const slots = new Map();
  for (const expr of expressions) {
    const [minutes,hour,dom,month,dow] = expr.replace(/\bMON\b/,'1').split(' ');
    assert.equal(month,'*');
    assert.ok(dom==='*' || dow==='*');
    assert.match(minutes,/^\d+(,\d+)*$/);
    for (let day=1;day<=30;day++) {
      // June 1 2026 is a Monday.
      if (dom!=='*' && !dom.split(',').map(Number).includes(day)) continue;
      if (dow!=='*' && Number(dow)!==day%7) continue;
      for (let h=0;h<24;h++) {
        if (hour!=='*' && h!==Number(hour)) continue;
        for (const m of minutes.split(',')) {
          const slot = day*1440+h*60+Number(m);
          slots.set(slot,(slots.get(slot)||0)+1);
        }
      }
    }
  }
  const counts = [...slots.values()];
  return [counts.reduce((n,v)=>n+v,0),counts.filter(v=>v>1).length];
}

function verify(snapshot,files) {
  const {repo,rules} = snapshot;
  let source = snapshot;
  if (files) {
    source = flows.extract(files);
    assert.equal(source.files,snapshot.files);
    assert.deepEqual(source.rules.map(({offset,length,...r})=>r),rules);
  }
  const r = flows.audit(source,{date:'2026-06-01',days:30,limit:1,flex:5});
  assert.equal(r.status,'optimal');
  assert.deepEqual([r.total,r.over,r.edits,r.moved],expected[repo]);
  assert.deepEqual(count(rules.map(x=>x.cron)),[r.total,r.over]);
  assert.deepEqual(count(r.rows.map(x=>x.to)),[r.total,0]);
  if (files) flows.patch(files,source,r);
  return [repo,snapshot.files,rules.length,r.total,r.over,r.nextOver,r.edits,r.moved];
}
if (require.main===module) {
  const [repo,folder] = process.argv.slice(2);
  const chosen = snapshots.filter(s=>!repo || s.repo===repo);
  if (!chosen.length || Boolean(repo)!==Boolean(folder))
    throw Error('Usage: node scripts/cases.js [owner/repo path/to/.github/workflows]');
  console.log('Repository\tFiles\tRules\tStarts\tBefore\tAfter\tEdits\tMoved');
  for (const s of chosen) console.log(verify(s,folder?readWorkflows(folder):null).join('\t'));
}
module.exports = verify;
