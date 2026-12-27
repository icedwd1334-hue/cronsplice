'use strict';
module.exports=function demo() {
  const snapshot=require('../examples/github/snapshots.json').find(x=>x.repo==='cli/cli');
  const data=require('../examples/history/cli-jobs.json');
  const plan=require('../src/workflows').audit(snapshot,{date:'2026-06-01',days:30,limit:1,flex:5});
  const replay=require('../src/preview')(snapshot,plan,data,1);
  if (!replay) throw Error('Unable to pair the built-in schedule and job sample');
  console.log('CronSplice   /   '+snapshot.repo+' @ '+snapshot.commit.slice(0,8));
  console.log('June 2026 calendar   ·   '+plan.limit+' scheduled start per minute');
  console.log('Minutes over limit   '+plan.over+' → '+plan.nextOver);
  for (const r of plan.rows.filter(x=>x.shift)) console.log('  '+r.file+':'+r.line+'   '+r.cron+' → '+r.to);
  console.log('December sample      '+replay.affected+' of '+replay.jobs+' jobs shifted');
  console.log('Simulated wait       '+replay.before+' s → '+replay.after+' s   (1 slot, edited runner labels)');
  console.log(replay.verdict+'. The two simultaneous CodeQL jobs move together.');
  return 0;
};
