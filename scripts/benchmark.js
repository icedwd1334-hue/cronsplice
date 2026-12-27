'use strict';

// Optional argument: a trusted local path to another CronSplice engine.
const path = require('node:path');
const {analyze,check} = process.argv[2] ? require(path.resolve(process.argv[2])) : require('..');
const config = {date:'2026-06-01',days:1,limit:3,flex:45,budget:20000};
const cases = [];
for (const count of [8,12,20,30,31]) {
  cases.push(['hourly-'+count,'0 * * * * job\n'.repeat(count)]);
}
for (const count of [8,12,20]) {
  const jobs = Array.from({length:count},(_,i)=>
    '# @job duration='+(2+(i*7)%6)+' flex='+(20+(i*3)%24)+'\n'+
    (i%3)+' * * * * job'+i);
  cases.push(['mixed-'+count,jobs.join('\n')]);
}
for (const [name,source] of cases) {
  const r = analyze(source,config);
  if (r.output && check(r.output,config).before.over) throw Error('Invalid output for '+name);
  console.log([name,r.status,r.edits??'-',r.distance??'-',r.nodes].join('\t'));
}
