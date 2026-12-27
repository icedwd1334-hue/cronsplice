"""Rebuild the offline examples from a pinned OpenTelemetry data checkout."""
import datetime as dt
import gzip
import json
import math
import sys
from pathlib import Path

root = Path(sys.argv[1])
jobs = {}
for day in (21, 22, 23):
    files = sorted((root / f'jobs/date=2026-12-{day}').glob('*.jsonl.gz'))
    assert len(files) == 24, f'Expected 24 collections on day {day}'
    for source in files:
        with gzip.open(source) as stream:
            for line in stream:
                j = json.loads(line)
                if j['event'] != 'schedule' or not all(j.get('job_'+k+'_at') for k in ('created','started','completed')):
                    continue
                a, b, c = [int(dt.datetime.fromisoformat(j['job_'+k+'_at'].replace('Z','+00:00')).timestamp())
                           for k in ('created','started','completed')]
                if not a <= b <= c:
                    continue
                assert b-a == j['queue_seconds']
                jobs[j['job_id']] = (j, a, b, c)

def pack(repo):
    selected = []
    runners = {}
    for j, a, b, c in jobs.values():
        if j['repository'] != repo:
            continue
        if repo == 'semantic-conventions' and j['workflow_name'] != 'Auto-update spec repo links':
            continue
        if repo == 'opentelemetry-collector-contrib' and (j['workflow_name'] != 'load-tests' or 'ubuntu-slim' in j['runner_labels']):
            continue
        pool = ','.join(sorted(j['runner_labels']))
        runner = j.get('runner_name')
        label = runners.setdefault(runner,'R'+str(len(runners)+1)) if runner else None
        rec = [str(j['job_id']),str(j['run_id']),j['workflow_name'],pool,a,b,c,j['job_conclusion'],label]
        if repo == 'semantic-conventions':
            rec.extend([j['job_name'],j['head_sha']])
        selected.append(rec)
    selected.sort(key=lambda r:(r[4],r[0]))
    return dict(repository='open-telemetry/'+repo,jobs=selected)

q = sorted(b-a for j,a,b,c in jobs.values())
print('all scheduled jobs',len(q),'repositories',len(set(j['repository'] for j,a,b,c in jobs.values())))
print('wait p50 p95 max total seconds',q[math.ceil(.5*len(q))-1],q[math.ceil(.95*len(q))-1],max(q),sum(q))
for status in ['success','failure','cancelled']:
    times = [c-b for j,a,b,c in jobs.values() if j['job_conclusion']==status]
    print(status,len(times),sum(times))
out = Path(__file__).resolve().parents[1]/'examples'/'history'
out.mkdir(exist_ok=True)
aggregate = {}
for j, a, b, c in jobs.values():
    row = aggregate.setdefault(j['repository'], {'wait':{},'outcomes':{}})
    row['wait'][b-a] = row['wait'].get(b-a,0)+1
    status = row['outcomes'].setdefault(j['job_conclusion'], [0,0])
    status[0] += 1
    status[1] += c-b
(out/'overview.json').write_bytes((json.dumps(aggregate,sort_keys=True,separators=(',',':'))+'\n').encode())
for repo in ('opentelemetry-collector-contrib','shared-workflows','semantic-conventions'):
    data = pack(repo)
    print(repo,len(data['jobs']))
    (out/(repo+'.json')).write_bytes((json.dumps(data,separators=(',',':'))+'\n').encode())
