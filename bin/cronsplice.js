#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const api = require('../src/engine');

const help = [
  'CronSplice · schedule review and runner history',
  '  cronsplice optimize [jobs.json] [--pool LABELS --slots 1 --flex 5 --edits 3 --pin PATH --protect]',
  '      [--workflows DIR] [--json | --markdown | --patch]    No file runs the OpenTelemetry demo',
  '  cronsplice demo                       Replay the offline GitHub CLI example',
  '  cronsplice collect OWNER/REPO [--runs 20 --workflow NAME.yml] > jobs.json',
  '  cronsplice history jobs.json [--slots 1 --flex 5 --plan audit.json --compare later.json --html | --json]',
  '  cronsplice kubernetes DIR [--zone UTC --duration 5 --limit 1 --json | --patch | --html]',
  '  cronsplice workflows DIR [--date DATE --days 30 --limit 1 --flex 5]',
  '      [--check] [--json | --patch | --html] [--summary] [--baseline DIR]',
  '  cronsplice check FILE|- [options]     Audit the input (exit 1 if over limit)',
  '  cronsplice plan  FILE|- [options]     Find a repair (exit 1 impossible, 3 unknown)',
  '  cronsplice fixture FILE|-            Strip commands, names and environment',
  '  cronsplice calibrate FILE|- --samples FILE.csv   Emit crontab with p95 runtime estimates',
  '',
  '  --limit N       Pool capacity (3)',
  '  --days N        Days from 00:00 UTC, 1–31 (7)',
  '  --date DATE     YYYY-MM-DD (today UTC)',
  '  --duration N    Unannotated runtime, 1–1440 minutes (5)',
  '  --flex N        Unannotated shift allowance, 0–59 minutes (0)',
  '  --pad N         Additional runtime per run, 0–60 minutes (0)',
  '  --budget N      Search nodes, 1–1000000 (20000)',
  '  --json          Machine report without raw commands or minute arrays',
  '  --stress        Find the first failing padding on a fitting schedule',
  '  --emit          plan only: print complete revised crontab to stdout',
  '',
  'Job annotations override defaults. Invalid input exits 2. Never executes jobs.'
].join('\n');

async function run(args) {
  if (args.length === 1 && ['--help','-h'].includes(args[0])) {
    console.log(help);
    return 0;
  }
  const [mode, file, ...flags] = args;
  if (mode==='optimize') return require('./optimize')(args.slice(1));
  if (mode==='demo' && args.length===1) return require('./demo')();
  if (mode==='history') return require('./history').history(file,flags);
  if (mode==='collect') {
    const jobs=require('./history');
    console.log(JSON.stringify(await jobs.collect(file,jobs.args(flags,['runs','workflow']))));
    return 0;
  }
  if (mode==='kubernetes') return require('./workflows')(file,flags,true);
  if (mode==='workflows') return require('./workflows')(file,flags);
  if (!['plan','check','fixture','calibrate'].includes(mode) || !file || file.startsWith('--'))
    throw Error(help);
  const config = {}, seen = new Set();
  for (let i=0; i<flags.length; i++) {
    const key = flags[i];
    if (seen.has(key)) throw Error('Repeated option ' + key);
    seen.add(key);
    if (key==='--samples' && mode==='calibrate') {
      if (!flags[++i] || flags[i].startsWith('--')) throw Error('Expected a CSV path');
      config.samples = flags[i]; continue;
    }
    if (key==='--stress') { config.stress = true; continue; }
    if (['--json','--emit'].includes(key)) continue;
    if (!['--date','--days','--limit','--budget','--duration','--flex','--pad'].includes(key))
      throw Error('Unknown option ' + key);
    if (++i >= flags.length) throw Error('Missing value for ' + key);
    config[key.slice(2)] = flags[i];
  }
  if (seen.has('--emit') && (mode !== 'plan' || seen.has('--json')))
    throw Error('--emit requires plan without --json');
  const buffer = fs.readFileSync(file === '-' ? 0 : file);
  const source = new TextDecoder('utf-8',{fatal:true, ignoreBOM:true}).decode(buffer);
  if (source.startsWith('\uFEFF')) throw Error('Remove the UTF-8 byte order mark first');
  if (mode==='calibrate') {
    if (seen.size!==1 || !config.samples) throw Error('calibrate requires only --samples FILE.csv');
    const csv = new TextDecoder('utf-8',{fatal:true}).decode(fs.readFileSync(config.samples));
    const estimates = api.estimate(source,csv);
    const output = api.tune(source,estimates);
    for (const e of estimates)
      console.error('Input L'+e.line+' · n='+e.count+' · p95 '+e.p95+'s → '+e.duration+' min');
    process.stdout.write(output);
    return 0;
  }
  if (mode === 'fixture') {
    if ([...seen].some(k=>!['--flex','--duration'].includes(k))) throw Error('fixture accepts only --flex and --duration');
    process.stdout.write(api.fixture(source,config));
    return 0;
  }
  const check = mode === 'check';
  const {series, output, ...r} = check ? api.check(source, config) : api.analyze(source, config);
  const code = check ? Number(r.before.over > 0) :
    r.status === 'unknown' ? 3 : r.after ? 0 : 1;
  const status = r.status;
  if (seen.has('--json')) {
    console.log(JSON.stringify(r, null, 2));
  } else {
    const emit = seen.has('--emit');
    if (emit && output !== null) process.stdout.write(output);
    const print = emit ? console.error : console.log;
    const stamp = new Date(Date.parse(r.date+'T00:00:00Z')+r.before.at*60000).toISOString().slice(0,16);
    print(status.toUpperCase() + ' · ' + r.days + 'd UTC · capacity ' + r.limit);
    if (r.pad) print('Runtime padding +'+r.pad+' min per run');
    print('Peak ' + r.before.peak + ' at ' + stamp + 'Z · ' + r.before.over + ' min over capacity');
    if (r.contributors.length) print('Peak lines: ' + r.contributors.map(j=>'L'+j.line+' ×'+j.units).join(', '));
    if (r.assumptions.defaultRuntime)
      print('Default runtime '+r.assumptions.runtime+' min on '+r.assumptions.defaultRuntime+' rows. Verify estimates.');
    if (r.before.over && r.assumptions.locked && !check && !r.after)
      print('Locked rows: '+r.assumptions.locked+'. Set flex on movable jobs. Use --flex N only for rows without explicit flex.');
    if (!check) {
      if (r.after) {
        print('Planned peak ' + r.after.peak + ' · ' + r.edits + ' edits · ' + r.distance + ' min total shift');
        for (const j of r.jobs.filter(j=>j.shift))
          print('L'+j.line+'  '+j.from+'  →  '+j.to+'  ('+(j.shift>0?'+':'')+j.shift+'m)');
      }
      print('Search ' + r.nodes + '/' + r.budget + ' nodes');
      if (['feasible','unknown'].includes(status)) print('Budget reached. Optimality unproven.');
    }
    if (r.stress) {
      const {safePad,failure} = r.stress;
      print('Fixed '+(check?'input':'plan')+' fits through +'+safePad+' min per run');
      if (failure) print('At +'+failure.pad+' min: '+failure.over+' min over capacity · peak '+
        failure.peak+' on '+failure.lines.map(n=>'L'+n).join(', '));
    } else if (config.stress) print('Stress test requires a fitting schedule.');
  }
  return code;
}

run(process.argv.slice(2)).then(code=>{process.exitCode=code;})
  .catch(e=>{console.error('cronsplice: '+e.message);process.exitCode=2;});
