# Kubernetes CronJobs and time zones

![Kubernetes example](kubernetes.png)

Select **Kubernetes** in the offline page, or run the following from a checkout.

```sh
node bin/cronsplice.js kubernetes examples/kubernetes --date 2026-06-01
node bin/cronsplice.js kubernetes examples/kubernetes --date 2026-06-01 --html > review.html
node bin/cronsplice.js kubernetes examples/kubernetes --date 2026-06-01 --patch > schedules.patch
git apply --check --directory=examples/kubernetes schedules.patch
```

The [example](../examples/kubernetes/mixed.yaml) is synthetic. Shanghai 08:00, Kolkata 05:30, UTC midnight and a New York quarter-hour trigger coincide at 00:00 UTC in June. Three minute edits reduce 30 over-limit minutes to zero while preserving 2,970 intended starts. One suspended resource is excluded. A 19-minute index job scheduled every 15 minutes still has 1,440 blocked starts under the simplified Forbid model. Moving other schedules cannot resolve that issue.

Read a flat folder of rendered YAML, including multi-document files. Use literal `batch/v1` CronJobs with unique names per namespace. Unspecified namespaces are grouped under default. Ordinary resources are ignored. Render Helm or Kustomize first and split List objects into documents. This reader does not validate Pod templates. Review patches in the source of truth before applying. Paths are relative to the manifest directory. Folder and calendar limits follow the [workflow flags](workflows.md).

- `spec.timeZone` overrides the assumed controller zone. Set `--zone Asia/Shanghai` or the controller field for missing zones. The default assumption is UTC. The real controller uses its local zone. Assumptions appear in the report.
- `spec.suspend: true` removes a resource from this simulation. No missed-start recovery is modeled. Use five cron fields and Sunday 0. Common hourly to yearly macros and standalone `?` fields are expanded and pinned. Unsupported expressions fail. The simulation uses the shared calendar subset, without controller-specific interval syntax.
- `--duration 5` sets runtime minutes. Use `metadata.annotations` key `cronsplice.io/duration` with a quoted 1–1440 minute value per resource. Allow counts arrivals while the same resource is busy, Forbid estimates blocked arrivals, Replace counts replacement attempts. A one-day warm-up is used. Long sequences under Forbid may depend on the initial phase. These are current-schedule estimates. The optimizer targets intended start density, independent of these estimates.
- The [Kubernetes controller](https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/) applies concurrency policy within one CronJob. Deadlines, outages, retries, catch-up, deletion latency, admission and resource placement are outside this model. A blocked instant might be started later.

## Clock changes

Both manifest and Actions audits use the runtime's IANA data. The UTC window is expanded against each local calendar. At a forward clock jump, nonexistent local times are skipped for CronJobs. For [Actions schedules](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#onschedule), affected matches advance to the first valid minute. Duplicate instants for one rule collapse. Both occurrences of a repeated local minute are counted conservatively. Confirm controller behavior for your environment.

Rules whose zone changes offset in the analysis interval or preceding day are pinned. Other moves must preserve every occurrence in the UTC window and remain inside the same local hour. The standalone crontab mode remains UTC. Use current Node and browser time-zone data for reproducible comparisons.
