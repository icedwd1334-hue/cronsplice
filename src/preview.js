'use strict';

// Only pair the built-in audit with jobs from the same pinned revision.
function createPreview(history) {
  return function preview(snapshot,plan,data,slots=1) {
    if (!snapshot.repo || snapshot.repo!==data.repository || !snapshot.commit ||
        !data.jobs.every(j=>j[10]===snapshot.commit) || !plan.edits || plan.nextOver!==0) return null;
    const replay=history.replayPlan(data,plan,slots);
    if (!replay.pools.length || replay.excluded.length) return null;
    const sum=key=>replay.pools.reduce((total,pool)=>total+pool[key].total,0);
    const before=sum('before'), after=sum('after');
    return {slots,before,after,jobs:data.jobs.length,affected:replay.pools.reduce((n,p)=>n+p.affected,0),
      verdict:before===after?'No queue time saved':Math.abs(before-after)+' s '+(after<before?'less':'more')+' waiting'};
  };
}
if (typeof module!=='undefined') module.exports=createPreview(require('./history'));
