'use strict';

// Keep the factory self-contained so an offline page can also run it in a worker.
function createCronSplice() {
  const DAY = 1440;
  const months = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
  const weekdays = 'SUN MON TUE WED THU FRI SAT'.split(' ');
  const names = ['minute', 'hour', 'day of month', 'month', 'weekday'];

  function integer(value, min, max, label) {
    const n = Number(value);
    if (!/^\d+$/.test(String(value)) || !Number.isInteger(n) || n < min || n > max)
      throw Error(label + ' must be an integer from ' + min + ' to ' + max);
    return n;
  }

  function field(token, i) {
    const aliases = i === 3 ? months : i === 4 ? weekdays : [];
    const lo = [0, 0, 1, 1, 0][i], hi = [59, 23, 31, 12, 7][i];
    const fail = () => { throw Error('invalid ' + names[i] + ' field "' + token + '"'); };
    function number(s) {
      const a = aliases.indexOf(s.toUpperCase());
      if (a >= 0) return lo + a;
      if (!/^\d+$/.test(s) || +s < lo || +s > hi) fail();
      return +s;
    }
    const values = new Set();
    for (const item of token.split(',')) {
      const [base, step = '1', ...extra] = item.split('/');
      if (extra.length || !/^\d+$/.test(step) || +step < 1 || +step > hi - lo + 1) fail();
      let a = lo, b = hi;
      if (base !== '*') {
        const pair = base.split('-');
        if (pair.length > 2 || (pair.length === 1 && item.includes('/'))) fail();
        a = number(pair[0]);
        b = number(pair.at(-1));
        if (b < a) fail();
      } else if (token.includes(',')) fail();
      for (let v = a; v <= b; v += +step) values.add(i === 4 && v === 7 ? 0 : v);
    }
    return [...values].sort((a,b) => a-b);
  }

  function parse(text, defaults = {}) {
    if (typeof text !== 'string' || text.length > 250000) throw Error('Expected up to 250,000 characters');
    const lines = text.split('\n'), jobs = [];
    let pending = null, annotation = null;
    lines.forEach((raw, index) => {
      const line = index + 1, s = raw.trim();
      try {
        if (raw.length > 8192 || /[\0\r]/.test(raw.replace(/\r$/, ''))) throw Error('invalid or oversized line');
        if (!s) return;
        if (/^#\s*@job\b/.test(s)) {
          if (pending) throw Error('previous @job has no schedule');
          pending = {};
          annotation = index;
          for (const part of s.replace(/^#\s*@job\b/, '').trim().split(/\s+/)) {
            const match = /^(duration|flex|weight|name)=(\S+)$/.exec(part);
            if (!match || Object.hasOwn(pending, match[1])) throw Error('invalid or repeated @job setting ' + part);
            pending[match[1]] = match[2];
          }
          return;
        }
        if (s.startsWith('#')) return;
        if (/^[A-Za-z_]\w*\s*=/.test(s)) {
          if (/^(CRON_TZ|TZ|RANDOM_DELAY)\s*=/.test(s)) throw Error('only deterministic UTC schedules supported');
          return;
        }
        const parts = s.split(/\s+/);
        if (parts.length < 6 || s.startsWith('@')) throw Error('expected five cron fields and a command');
        const tokens = parts.slice(0,5);
        const fields = tokens.map(field);
        const meta = pending || {};
        const duration = integer(meta.duration ?? defaults.duration ?? 5, 1, DAY, 'duration');
        const weight = integer(meta.weight ?? 1, 1, 1000, 'weight');
        const flex = integer(meta.flex ?? defaults.flex ?? 0, 0, 59, 'flex');
        const name = meta.name || parts[5].split('/').at(-1) || 'job-' + line;
        jobs.push({line, name, duration, weight, flex, tokens, fields, annotation, explicit: Object.keys(meta)});
        pending = null;
        annotation = null;
      } catch (e) { throw Error('Line ' + line + ': ' + e.message); }
    });
    if (pending) throw Error('Last @job has no schedule');
    if (!jobs.length || jobs.length > 100) throw Error('Expected 1–100 jobs');
    return {lines, jobs};
  }

  function calendar(job, date, days) {
    const [minutes, hours, dom, mon, dow] = job.fields;
    const either = !job.tokens[2].startsWith('*') && !job.tokens[4].startsWith('*');
    const starts = [];
    // A full preceding UTC day covers even the longest accepted duration.
    for (let d = -1; d < days; d++) {
      const when = new Date(date + d * 86400000);
      if (!mon.includes(when.getUTCMonth()+1)) continue;
      const a = dom.includes(when.getUTCDate()), b = dow.includes(when.getUTCDay());
      if (either ? a || b : a && b) {
        for (const h of hours) for (const m of minutes) starts.push(d * DAY + h * 60 + m);
      }
    }
    return starts;
  }

  const zoneCache = new Map();
  function zoneInfo(zone) {
    if (typeof zone!=='string' || !/^[A-Za-z][A-Za-z0-9_+/-]{0,79}$/.test(zone))
      throw Error('Expected an IANA time zone');
    try { return new Intl.DateTimeFormat('en-US',{timeZone:zone,timeZoneName:'longOffset',hour:'numeric'}); }
    catch { throw Error('Unknown time zone '+zone); }
  }
  function segments(zone,epoch,days) {
    const key=zone+' '+epoch+' '+days;
    if (zoneCache.has(key)) return zoneCache.get(key);
    const fmt=zoneInfo(zone);
    const offset=t=>{
      const value=fmt.formatToParts(epoch+60000*t).find(x=>x.type==='timeZoneName').value;
      if (value==='GMT') return 0;
      const m=/^GMT([+-])(\d\d):(\d\d)$/.exec(value);
      if (!m) throw Error('Unsupported historical offset '+value);
      return (m[1]==='-'?-1:1)*(60*Number(m[2])+Number(m[3]));
    };
    const out=[];
    let start=-DAY, delta=offset(start);
    for (let t=start+60;t<days*DAY;t+=60) {
      const next=offset(t);
      if (next===delta) continue;
      let at=t-59;
      while (at<t && offset(at)===delta) at++;
      out.push({start,end:at,delta});
      start=at;
      delta=next;
    }
    out.push({start,end:days*DAY,delta});
    if (zoneCache.size>=128) zoneCache.clear();
    zoneCache.set(key,out);
    return out;
  }
  function schedule(job,epoch,days,zone='UTC',github=false) {
    if (zone==='UTC' || zone==='Etc/UTC') return calendar(job,epoch,days);
    const spans=segments(zone,epoch,days);
    const local=calendar(job,epoch-86400000,days+2).map(t=>t-DAY);
    const starts=new Set();
    for (const [i,{start,end,delta}] of spans.entries()) {
      if (github && i && delta>spans[i-1].delta &&
          local.some(t=>t>=start+spans[i-1].delta && t<start+delta)) starts.add(start);
      for (const t of local) if (start<=t-delta && t-delta<end) starts.add(t-delta);
    }
    return [...starts];
  }

  function profile(starts, duration, weight, shift, size) {
    const diff = new Int32Array(size + 1);
    for (const t of starts) {
      const a = Math.max(0,t+shift), b = Math.min(size,t+shift+duration);
      if (a < b) { diff[a] += weight; diff[b] -= weight; }
    }
    for (let t = 1; t < size; t++) diff[t] += diff[t-1];
    return diff.subarray(0, size);
  }

  function stats(load, limit) {
    let peak = 0, at = 0, over = 0, excess = 0;
    for (let t = 0; t < load.length; t++) {
      if (load[t] > peak) { peak = load[t]; at = t; }
      if (load[t] > limit) { over++; excess += load[t]-limit; }
    }
    return {peak, at, over, excess};
  }

  // Try complete schedules before spending the budget on proofs. Every
  // accepted placement fits at every minute, including previous-day work.
  function seedPlan(rows, order, limit) {
    const pool = new Int32Array(rows[0][0].load.length);
    const selection = Array(rows.length).fill(0);
    let edits = 0, distance = 0;
    for (const i of order) {
      const pick = rows[i].find(({load}) => {
        for (let t=0; t<pool.length; t++) if (pool[t]+load[t]>limit) return false;
        return true;
      });
      if (!pick) return null;
      for (let t=0; t<pool.length; t++) pool[t] += pick.load[t];
      selection[i] = pick.shift;
      if (pick.shift) edits++;
      distance += pick.cost;
    }
    return {selection, edits, distance};
  }

  // Simultaneous, equal-weight runs with nonnegative shifts can be
  // partitioned into lanes. In a lane of length n each duration delays
  // n-1, n-2, ..., 0 other starts. Balanced lane lengths minimize those
  // coefficients. Pair the largest coefficients with the shortest runs.
  function cohortBounds(jobs, rows, limit, pad) {
    const groups = new Map();
    for (const [i, job] of jobs.entries()) {
      if (job.first == null || rows[i].some(o=>o.shift<0)) continue;
      const key = [job.first,job.weight].join('/');
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(i);
    }
    let edits = 0, distance = 0;
    for (const group of groups.values()) {
      const job = jobs[group[0]], lanes = Math.floor(limit/job.weight);
      if (!lanes) return {impossible:true};
      const deadlines = group.map(i=>rows[i].at(-1).shift).sort((a,b)=>a-b);
      const durations = group.map(i=>jobs[i].duration+pad).sort((a,b)=>a-b);
      for (let k=lanes; k<group.length; k++) {
        const earliest = Math.floor(k/lanes)*durations[0];
        if (deadlines[k]<earliest) return {impossible:true};
        edits++;
        distance += Math.floor(k/lanes)*durations[group.length-1-k];
      }
    }
    return {edits,distance};
  }

  // Branch on a violated minute. At least one still-free job must reduce
  // its contribution there. Assign each solution to its first such reducer.
  function solve(rows, load, limit, budget, jobs, pad, overloaded) {
    const selection = rows.map(() => 0), fixed = rows.map(() => false);
    let best = null, nodes = 0, stopped = false;
    const bound = cohortBounds(jobs,rows,limit,pad);
    if (bound.impossible) return {best, nodes:1, stopped};
    const ids = rows.map((_,i)=>i);
    const lockedFirst = (a,b) => Number(rows[b].length===1)-Number(rows[a].length===1);
    const orders = [
      (a,b)=>rows[a].length-rows[b].length || jobs[a].duration-jobs[b].duration,
      (a,b)=>lockedFirst(a,b) || jobs[b].weight-jobs[a].weight || jobs[b].duration-jobs[a].duration,
      (a,b)=>lockedFirst(a,b) || jobs[a].duration-jobs[b].duration
    ];
    if (overloaded) for (const compare of orders) {
      // Charge a full path even if a greedy pass fails early.
      if (nodes+rows.length+1 >= budget) break;
      nodes += rows.length+1;
      const candidate = seedPlan(rows,ids.slice().sort(compare),limit);
      if (!candidate) continue;
      if (!best || candidate.edits < best.edits ||
          (candidate.edits===best.edits && candidate.distance<best.distance)) best = candidate;
      if (best.edits===bound.edits && best.distance===bound.distance)
        return {best, nodes, stopped};
    }
    function visit(edits, distance) {
      if (nodes >= budget) { stopped = true; return; }
      nodes++;
      let peak = limit, at = -1;
      for (let t = 0; t < load.length; t++) {
        if (load[t] > peak) { peak = load[t]; at = t; }
      }
      if (at < 0) {
        best = {edits, distance, selection: selection.slice()};
        return;
      }
      if (best && edits >= best.edits) return;
      const moves = [];
      for (let i = 0; i < rows.length; i++) {
        if (fixed[i]) continue;
        const options = rows[i], current = options[0].load[at];
        if (!current) continue;
        const choices = options.filter(o => o.load[at] < current);
        if (choices.length) moves.push({i, choices, gain: current - Math.min(...choices.map(o => o.load[at]))});
      }
      moves.sort((a,b) => b.gain - a.gain || a.choices.length - b.choices.length);
      let need = peak-limit, bound = 0;
      while (need > 0 && bound < moves.length) need -= moves[bound++].gain;
      if (need > 0 || (best && (edits + bound > best.edits ||
          (edits + bound === best.edits && distance + bound >= best.distance)))) return;

      // Earlier jobs may still move, but cannot be reducers at this minute.
      // Narrow their domains until all sibling branches have been visited.
      const saved = [];
      for (const {i,choices} of moves) {
        const original = rows[i], base = original[0].load;
        fixed[i] = true;
        for (const o of choices) {
          const cost = distance + o.cost;
          if (best && edits+1 === best.edits && cost >= best.distance) continue;
          selection[i] = o.shift;
          for (let t=0; t<load.length; t++) load[t] += o.load[t]-base[t];
          visit(edits+1, cost);
          for (let t=0; t<load.length; t++) load[t] -= o.load[t]-base[t];
          if (stopped) break;
        }
        selection[i] = 0;
        fixed[i] = false;
        if (stopped) break;
        saved.push([i,original]);
        rows[i] = original.filter(o => o.load[at] >= base[at]);
      }
      for (const [i, original] of saved) rows[i] = original;
    }
    visit(0,0);
    return {best, nodes, stopped};
  }

  function fixture(text, config = {}) {
    const {jobs} = parse(text, config);
    return jobs.map(({duration,weight,flex,tokens},i) =>
      '# @job name=job-'+(i+1)+' duration='+duration+' weight='+weight+' flex='+flex+'\n'+
      tokens.join(' ')+' :').join('\n')+'\n';
  }

  // Strict two-column input. Never guess which of two same-named jobs
  // a measurement belongs to. Sampling is per run, not per minute.
  function estimate(text, csv, defaults = {}) {
    const {jobs} = parse(text,defaults);
    if (typeof csv!=='string' || csv.length>2000000)
      throw Error('Expected up to 2,000,000 characters of runtime samples');
    const [header,...rows] = csv.trim().split(/\r?\n/);
    if (header.trim()!=='job,seconds') throw Error('Expected the header job,seconds');
    const groups = new Map();
    for (const [index,row] of rows.entries()) {
      if (!row.trim()) continue;
      const cells = row.split(',').map(s=>s.trim());
      const [name,value] = cells;
      if (cells.length!==2 || !name || /["\s]/.test(name) || !/^\d+(\.\d+)?$/.test(value) ||
          !(Number(value)>0 && Number(value)<=86400))
        throw Error('CSV row '+(index+2)+': expected job and positive seconds up to 86400');
      if (!groups.has(name)) {
        const matches = jobs.filter(j=>j.name===name);
        if (matches.length!==1)
          throw Error('CSV row '+(index+2)+': '+(matches.length?'ambiguous':'unknown')+' job. Use a unique @job name.');
        groups.set(name,{job:matches[0],values:[]});
      }
      groups.get(name).values.push(+value);
    }
    if (!groups.size) throw Error('No runtime samples');
    return Array.from(groups.values(),({job,values})=>{
      values.sort((a,b)=>a-b);
      const p95 = values[Math.ceil(95*values.length/100)-1];
      return {line:job.line, count:values.length, p95, duration:Math.ceil(p95/60)};
    });
  }

  // Tune parameters without rewriting command lines or unrelated comments.
  function tune(text, changes, defaults = {}) {
    const {lines,jobs} = parse(text,defaults);
    const pending = new Map();
    for (const change of changes) {
      const job = jobs.find(j=>j.line===change.line);
      if (!job || pending.has(job.line)) throw Error('Invalid or duplicate job line');
      const attrs = [];
      if (job.explicit.includes('name')) attrs.push('name='+job.name);
      for (const key of ['duration','weight','flex']) {
        if (!Object.hasOwn(change,key) && !job.explicit.includes(key)) continue;
        const value = change[key] ?? job[key];
        integer(value, key==='flex'?0:1, {duration:DAY,weight:1000,flex:59}[key],key);
        attrs.push(key+'='+value);
      }
      if (attrs.length) pending.set(job.line,{job,meta:'# @job '+attrs.join(' ')});
    }
    const ending = text.includes('\r\n') ? '\r\n' : '\n';
    for (const {job,meta} of pending.values()) {
      if (job.annotation===null) lines[job.line-1] = meta+ending+lines[job.line-1];
      else lines[job.annotation] = meta+(lines[job.annotation].endsWith('\r')?'\r':'');
    }
    const revised = lines.join('\n');
    parse(revised,defaults);
    return revised;
  }

  // Compare the exact pool occupants in a bounded chart window. The
  // previous day supplies any runs still active at the left edge.
  function inspect(text, report, start, span) {
    const {jobs} = parse(text);
    const date = Date.parse(report.date+'T00:00:00Z');
    const size = integer(span,1,DAY,'span');
    const base = integer(start,0,report.days*DAY-size,'start');
    const day = Math.floor(base/DAY);
    return jobs.map((j,i)=>{
      const info = report.jobs[i];
      const starts = calendar(j,date+day*86400000,2).map(t=>t-base%DAY);
      const series = shift=>profile(starts,info.duration+report.pad,info.weight,shift,size);
      return {job:info,before:series(0),after:info.shift===null ? null : series(info.shift)};
    });
  }

  // The load of a fixed schedule is monotone in uniform padding. Re-solving
  // each probe would measure a different property and hide fragile plans.
  function stress(text, config, currentPad) {
    const {jobs} = parse(text,config);
    let low = currentPad;
    const ceiling = Math.min(60,...jobs.map(j=>DAY-j.duration));
    let high = ceiling+1, failure = null;
    while (low+1 < high) {
      const pad = Math.floor((low+high)/2);
      const probe = analyze(text,{...config,pad,stress:false},true);
      if (!probe.before.over) low = pad;
      else {
        high = pad;
        failure = {pad, ...probe.before, lines:probe.contributors.map(c=>c.line)};
      }
    }
    return {safePad:low,ceiling,failure};
  }

  function analyze(text, config = {}, auditOnly = false) {
    const date = config.date ?? new Date().toISOString().slice(0,10);
    const epoch = Date.parse(date+'T00:00:00Z');
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(epoch) ||
        new Date(epoch).toISOString().slice(0,10) !== date) throw Error('Expected a valid UTC date YYYY-MM-DD');
    const days = integer(config.days ?? 7, 1, 31, 'days');
    const limit = integer(config.limit ?? 3, 1, 1000000, 'limit');
    const budget = integer(config.budget ?? 20000, 1, 1000000, 'budget');
    const pad = integer(config.pad ?? 0, 0, 60, 'pad');
    const {lines,jobs} = parse(text, config);
    const size = days * DAY, load = new Int32Array(size);
    let cells = 0;
    const cache = new Map();
    const rows = jobs.map((job,i) => {
      if (job.duration+pad > DAY) throw Error('Line '+job.line+': runtime plus pad exceeds 1440 minutes');
      const zone=config.zones?.[i]??'UTC';
      const starts = schedule(job,epoch,days,zone,config.github);
      job.first = starts.find(t=>t>=0);
      job.runs = starts.filter(t => t >= 0).length;
      const minutes = job.fields[0], shifts = [0];
      const utc=zone==='UTC' || zone==='Etc/UTC';
      job.transition=!utc && segments(zone,epoch,days).length>1;
      const valid=d=>{
        if (utc) return true;
        const moved=schedule({...job,fields:[minutes.map(m=>m+d),...job.fields.slice(1)]},epoch,days,zone,config.github);
        return moved.length===starts.length && starts.every((t,j)=>moved[j]===t+d && (t<0)===(moved[j]<0));
      };
      if (!auditOnly && !job.transition && starts.length) for (let d = 1; d <= job.flex; d++) {
        if (minutes.at(-1)+d < 60 && valid(d)) shifts.push(d);
        if (minutes[0]-d >= 0 && valid(-d)) shifts.push(-d);
      }
      const key = job.tokens.concat(job.duration,job.weight,zone).join(' ');
      if (!cache.has(key)) cache.set(key,new Map());
      const profiles = cache.get(key);
      const options = shifts.map(shift => {
        if (!profiles.has(shift)) {
          cells += size;
          if (cells > 24000000) throw Error('Too many minute profiles. Reduce days or flex.');
          profiles.set(shift,profile(starts,job.duration+pad,job.weight,shift,size));
        }
        const cost = Math.abs(shift)*(config.byRuns ? Math.max(1,job.runs) : 1);
        return {shift,cost,load:profiles.get(shift)};
      });
      for (let t=0; t<size; t++) load[t] += options[0].load[t];
      return options;
    });
    const before = stats(load, limit);
    const contributors = jobs.flatMap((j,i) => {
      const units = rows[i][0].load[before.at];
      return units ? [{line:j.line, name:j.name, units}] : [];
    });
    const metadata = {date, days, limit, pad, before, contributors};
    const assumptions = {
      defaultRuntime: jobs.filter(j=>!j.explicit.includes('duration')).length,
      locked:jobs.filter(j=>!j.flex).length,
      runtime:integer(config.duration ?? 5,1,DAY,'duration')
    };
    if (auditOnly) return {...metadata,assumptions,status:before.over?'over':'clear',
      stress:config.stress && !before.over ? stress(text,{...config,date},pad) : null};
    const {best, nodes, stopped} = solve(rows, load, limit, budget, jobs, pad, before.over);
    const status = best ? (stopped ? 'feasible' : 'optimal') : (stopped ? 'unknown' : 'infeasible');
    const planned = new Int32Array(size);
    const report = jobs.map((job,i) => {
      const {line, name, duration, weight, flex, runs, tokens, fields, explicit} = job;
      const shift = best ? best.selection[i] : null;
      const next = [...tokens];
      if (shift) {
        next[0] = fields[0].map(m => m+shift).join(',');
        lines[line-1] = lines[line-1].replace(/^(\s*)\S+/, (_,indent) => indent + next[0]);
      }
      if (best) {
        const chosen = rows[i].find(o => o.shift === shift);
        for (let t=0; t<size; t++) planned[t] += chosen.load[t];
      }
      return {line, name, duration, weight, flex, runs, explicit, options: rows[i].length,...(job.transition?{transition:true}:{}),
        from: tokens.join(' '), to: best ? next.join(' ') : null, shift};
    });
    const output = best ? lines.join('\n') : null;
    return {...metadata, assumptions, budget, nodes, status, jobs:report,
      after: best ? stats(planned, limit) : null, edits:best?.edits ?? null,
      distance:best?.distance ?? null, output,
      stress:config.stress && best ? stress(output,{...config,date},pad) : null,
      series:{before:load, after:best ? planned : null}};
  }
  return {parse, analyze, fixture, estimate, tune, inspect, schedule,zoneInfo,check:(text,config)=>analyze(text,config,true)};
}
if (typeof module !== 'undefined') module.exports = createCronSplice();
