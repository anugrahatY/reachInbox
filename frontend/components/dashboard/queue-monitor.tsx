"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import {
  ArrowClockwiseIcon,
  ArrowCounterClockwiseIcon,
  CheckCircleIcon,
  ClockIcon,
  EyeIcon,
  GaugeIcon,
  WarningCircleIcon,
  XIcon,
} from "@phosphor-icons/react"
import { DashboardSidebar } from "@/components/dashboard/dashboard-sidebar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { api } from "@/lib/api"

type User = { name: string; email: string; image: string | null }
type QueueCounts = { waiting: number; active: number; delayed: number; completed: number; failed: number; paused: number; total: number }
type QueueHealth = {
  redisConnected: boolean
  queueAvailable: boolean
  workerStatus: "healthy" | "unavailable"
  workerCount: number
  workerConcurrency: number
  lastSuccessfulJobAt: string | null
  checkedAt: string
}
type QueueJob = {
  jobId: string
  emailId: string | null
  campaignId: string | null
  status: string
  timestamp: number | null
  processedOn: number | null
  finishedOn: number | null
  attemptsMade: number
  failureReason: string | null
}
type JobsResponse = { success: boolean; data: QueueJob[]; page: number; limit: number; total: number }
type JobDetails = QueueJob & { name: string; scheduledAt: string | null }

const statuses = ["all", "waiting", "active", "delayed", "completed", "failed"] as const

function dateTime(value: number | string | null) {
  if (value === null) return "—"
  const date = typeof value === "number" ? new Date(value) : new Date(value)
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date)
}

function statusVariant(status: string): "default" | "secondary" | "destructive" | "outline" {
  if (status === "failed") return "destructive"
  if (status === "active") return "default"
  if (status === "completed") return "secondary"
  return "outline"
}

function StatePill({ label, healthy }: { label: string; healthy: boolean | null }) {
  return <span className="inline-flex items-center gap-2 text-sm"><span className={`size-2 rounded-full ${healthy === null ? "bg-muted-foreground" : healthy ? "bg-emerald-500" : "bg-destructive"}`} />{label}<span className="text-muted-foreground">{healthy === null ? "Unavailable" : healthy ? "Connected" : "Disconnected"}</span></span>
}

export function QueueMonitor({ user }: { user: User }) {
  const [counts, setCounts] = useState<QueueCounts | null>(null)
  const [health, setHealth] = useState<QueueHealth | null>(null)
  const [jobs, setJobs] = useState<QueueJob[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<(typeof statuses)[number]>("all")
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [details, setDetails] = useState<JobDetails | null>(null)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [retrying, setRetrying] = useState<string | null>(null)
  const requestInFlight = useRef(false)
  const pageSize = 20

  const refresh = useCallback(async (showLoading = false) => {
    if (requestInFlight.current || document.visibilityState !== "visible") return
    requestInFlight.current = true
    if (showLoading) setLoading(true)
    else setRefreshing(true)
    try {
      const [statsResult, healthResult, jobsResult] = await Promise.all([
        api<{ success: boolean; data: QueueCounts }>("/api/queues/stats"),
        api<{ success: boolean; data: QueueHealth }>("/api/queues/health"),
        api<JobsResponse>(`/api/queues/jobs?page=${page}&limit=${pageSize}&status=${status}`),
      ])
      setCounts(statsResult.data)
      setHealth(healthResult.data)
      setJobs(jobsResult.data)
      setTotal(jobsResult.total)
      setError(null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load queue status.")
    } finally {
      setLoading(false)
      setRefreshing(false)
      requestInFlight.current = false
    }
  }, [page, status])

  useEffect(() => {
    void refresh(true)
    const timer = window.setInterval(() => void refresh(), 5000)
    const onVisibility = () => { if (document.visibilityState === "visible") void refresh() }
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [refresh])

  async function openDetails(jobId: string) {
    setDetails(null)
    setDetailError(null)
    try {
      const result = await api<{ success: boolean; data: JobDetails }>(`/api/queues/jobs/${encodeURIComponent(jobId)}`)
      setDetails(result.data)
    } catch (caught) {
      setDetailError(caught instanceof Error ? caught.message : "Could not load job details.")
    }
  }

  async function retryJob(job: QueueJob) {
    if (!window.confirm(`Retry failed job ${job.jobId}? The email may be sent again.`)) return
    setRetrying(job.jobId)
    setError(null)
    try {
      await api<{ success: boolean }>(`/api/queues/jobs/${encodeURIComponent(job.jobId)}/retry`, { method: "POST" })
      await refresh()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not retry this job.")
    } finally {
      setRetrying(null)
    }
  }

  const cards = [
    { label: "Waiting", key: "waiting" as const, icon: ClockIcon },
    { label: "Active", key: "active" as const, icon: GaugeIcon },
    { label: "Delayed", key: "delayed" as const, icon: ArrowClockwiseIcon },
    { label: "Completed", key: "completed" as const, icon: CheckCircleIcon },
    { label: "Failed", key: "failed" as const, icon: WarningCircleIcon },
  ]

  return (
    <div className="min-h-svh bg-muted/35 text-foreground">
      <DashboardSidebar user={user} showQueueMonitor />
      <main className="min-h-svh lg:ml-64">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div><p className="mb-2 text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">Operations</p><h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Queue Monitor</h1><p className="mt-2 text-sm text-muted-foreground">Live state for the email worker queue and its jobs.</p></div>
          <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={() => void refresh()} disabled={refreshing}><ArrowClockwiseIcon className={refreshing ? "animate-spin" : undefined} />Refresh</Button><Button variant="outline" size="sm" render={<a href="/admin/queues" target="_blank" rel="noreferrer" />}>Bull Board</Button></div>
        </div>

        {error && <div role="alert" className="mb-5 flex items-start justify-between gap-3 border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"><div><p className="font-medium">Queue monitor request failed</p><p className="mt-1 text-muted-foreground">{error}</p></div><Button variant="outline" size="sm" onClick={() => void refresh(true)}>Retry</Button></div>}

        <section aria-label="Queue job counts" className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {cards.map(({ label, key, icon: Icon }) => <div key={key} className="rounded-xl border bg-background p-4"><div className="flex items-center justify-between text-sm text-muted-foreground"><span>{label} jobs</span><Icon className="size-4" /></div>{loading && !counts ? <Skeleton className="mt-3 h-8 w-16" /> : <p className="mt-2 text-2xl font-semibold tabular-nums">{(counts?.[key] ?? 0).toLocaleString()}</p>}</div>)}
        </section>

        <section className="mb-7 rounded-xl border bg-background p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between"><div><h2 className="text-sm font-semibold">Queue health</h2><p className="mt-1 text-xs text-muted-foreground">Worker availability is based on live worker heartbeats.</p></div><span className="text-xs text-muted-foreground">Updated {health ? dateTime(health.checkedAt) : "—"}</span></div>
          {health ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatePill label="Redis" healthy={health.redisConnected} />
            <StatePill label="Email queue" healthy={health.queueAvailable} />
            <span className="inline-flex items-center gap-2 text-sm"><span className={`size-2 rounded-full ${health.workerStatus === "healthy" ? "bg-emerald-500" : "bg-muted-foreground"}`} />Worker<span className="text-muted-foreground">{health.workerStatus === "healthy" ? `${health.workerCount} online` : "Unavailable"}</span></span>
            <span className="text-sm">Concurrency <span className="ml-1 text-muted-foreground">{health.workerStatus === "healthy" ? health.workerConcurrency : "—"}</span></span>
            <span className="text-sm sm:col-span-2 xl:col-span-4">Last successful job <span className="ml-1 text-muted-foreground">{health.lastSuccessfulJobAt ? dateTime(health.lastSuccessfulJobAt) : "No successful job recorded"}</span></span>
          </div> : loading ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-5 w-36" />)}</div> : <p className="text-sm text-muted-foreground">Health information is unavailable.</p>}
        </section>

        <section className="overflow-hidden rounded-xl border bg-background">
          <div className="flex flex-col justify-between gap-3 border-b px-4 py-4 sm:flex-row sm:items-center sm:px-5">
            <div><h2 className="text-sm font-semibold">Email jobs</h2><p className="mt-1 text-xs text-muted-foreground">{total.toLocaleString()} {status === "all" ? "jobs" : `${status} jobs`}</p></div>
            <label className="flex items-center gap-2 text-sm">Status <select className="h-9 rounded-md border bg-background px-3 text-sm" value={status} onChange={(event) => { setStatus(event.target.value as typeof status); setPage(1) }}>{statuses.map((option) => <option key={option} value={option}>{option === "all" ? "All statuses" : option[0].toUpperCase() + option.slice(1)}</option>)}</select></label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left text-sm">
              <thead className="bg-muted/30 text-xs text-muted-foreground"><tr><th className="px-4 py-3 font-medium">Job ID</th><th className="px-4 py-3 font-medium">Email ID</th><th className="px-4 py-3 font-medium">Campaign ID</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 font-medium">Attempts</th><th className="px-4 py-3 font-medium">Created</th><th className="px-4 py-3 text-right font-medium">Actions</th></tr></thead>
              <tbody className="divide-y">
                {loading && jobs.length === 0 ? Array.from({ length: 5 }, (_, index) => <tr key={index}>{Array.from({ length: 7 }, (_, cell) => <td key={cell} className="px-4 py-4"><Skeleton className="h-4 w-20" /></td>)}</tr>) : jobs.map((job) => <tr key={job.jobId} className="hover:bg-muted/15"><td className="max-w-48 truncate px-4 py-3 font-mono text-xs" title={job.jobId}>{job.jobId}</td><td className="max-w-40 truncate px-4 py-3 font-mono text-xs" title={job.emailId ?? "—"}>{job.emailId ?? "—"}</td><td className="max-w-40 truncate px-4 py-3 font-mono text-xs" title={job.campaignId ?? "—"}>{job.campaignId ?? "—"}</td><td className="px-4 py-3"><Badge variant={statusVariant(job.status)}>{job.status}</Badge></td><td className="px-4 py-3 tabular-nums">{job.attemptsMade}</td><td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">{dateTime(job.timestamp)}</td><td className="px-4 py-3"><div className="flex justify-end gap-2"><Button variant="outline" size="sm" onClick={() => void openDetails(job.jobId)}><EyeIcon />Details</Button>{job.status === "failed" && <Button variant="outline" size="sm" disabled={retrying === job.jobId} onClick={() => void retryJob(job)}><ArrowCounterClockwiseIcon />{retrying === job.jobId ? "Retrying…" : "Retry"}</Button>}</div></td></tr>)}
                {!loading && jobs.length === 0 && <tr><td colSpan={7} className="px-6 py-16 text-center"><div className="mx-auto mb-3 flex size-10 items-center justify-center rounded-full bg-muted"><CheckCircleIcon className="size-5 text-muted-foreground" /></div><p className="text-sm font-medium">No {status === "all" ? "queue" : status} jobs found</p><p className="mt-1 text-sm text-muted-foreground">Jobs will appear here when they enter the email queue.</p></td></tr>}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t px-4 py-3 text-xs text-muted-foreground sm:px-5"><span>Page {page} of {Math.max(1, Math.ceil(total / pageSize))}</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}>Previous</Button><Button size="sm" variant="outline" disabled={page * pageSize >= total || loading} onClick={() => setPage((value) => value + 1)}>Next</Button></div></div>
        </section>
      </div>

      {(details || detailError) && <div className="fixed inset-0 z-50 flex justify-end bg-black/40" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setDetails(null); setDetailError(null) } }}><section role="dialog" aria-modal="true" aria-labelledby="job-details-title" className="h-full w-full max-w-lg overflow-y-auto border-l bg-background p-5 shadow-xl sm:p-7"><div className="mb-6 flex items-start justify-between"><div><h2 id="job-details-title" className="text-lg font-semibold">Job details</h2><p className="mt-1 text-sm text-muted-foreground">Execution metadata and sanitized failure information.</p></div><Button variant="ghost" size="icon" aria-label="Close job details" onClick={() => { setDetails(null); setDetailError(null) }}><XIcon /></Button></div>{detailError ? <div role="alert" className="text-sm text-destructive">{detailError}</div> : details ? <dl className="grid gap-4 text-sm">{([["Job ID", details.jobId], ["Email ID", details.emailId], ["Campaign ID", details.campaignId], ["Job name", details.name], ["Status", details.status], ["Attempts", String(details.attemptsMade)], ["Created", dateTime(details.timestamp)], ["Processing started", dateTime(details.processedOn)], ["Completed", dateTime(details.finishedOn)], ["Scheduled for", dateTime(details.scheduledAt)], ["Failure reason", details.failureReason]] as const).map(([term, value]) => <div key={term} className="border-b pb-3"><dt className="text-xs text-muted-foreground">{term}</dt><dd className="mt-1 break-words font-medium">{value ?? "—"}</dd></div>)}</dl> : <p className="text-sm text-muted-foreground">Loading job details…</p>}</section></div>}
      </main>
    </div>
  )
}
