"use client"

import { useRef, useState, type FormEvent, type ChangeEvent } from "react"
import { ClockIcon, FileCsvIcon, UsersThreeIcon, XIcon } from "@phosphor-icons/react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { parseEmailLeads } from "@/lib/email-leads"
import { scheduleCampaign } from "@/lib/dashboard-api"

type Props = {
  onClose: () => void
  onScheduled: (campaign: { id: string; subject: string; count: number; startTime: string }) => void
}

function localDateTimeAfter(minutes: number) {
  const date = new Date(Date.now() + minutes * 60_000)
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 16)
}

const labelClass = "mb-1.5 block text-sm font-medium"
const helperClass = "mt-1 text-xs text-muted-foreground"

export function ComposeDialog({ onClose, onScheduled }: Props) {
  const fileInput = useRef<HTMLInputElement>(null)
  const senderId = process.env.NEXT_PUBLIC_DEFAULT_SENDER_ID ?? ""
  const [subject, setSubject] = useState("")
  const [body, setBody] = useState("")
  const [emails, setEmails] = useState<string[]>([])
  const [fileName, setFileName] = useState("")
  const [duplicates, setDuplicates] = useState(0)
  const [startTime, setStartTime] = useState(localDateTimeAfter(5))
  const [delaySeconds, setDelaySeconds] = useState("2")
  const [hourlyLimit, setHourlyLimit] = useState("100")
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setError(null)

    if (!/\.(csv|txt)$/i.test(file.name)) {
      setError("Choose a CSV or plain-text file.")
      event.target.value = ""
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("The lead file must be 5 MB or smaller.")
      event.target.value = ""
      return
    }

    const parsed = parseEmailLeads(await file.text())
    setEmails(parsed.emails)
    setDuplicates(parsed.duplicates)
    setFileName(file.name)
    if (parsed.emails.length === 0) setError("No valid email addresses were found in this file.")
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(senderId.trim())) {
      setError("Enter a valid sender ID. The schedule API requires a configured sender.")
      return
    }
    if (!emails.length) {
      setError("Upload a CSV or text file containing at least one email address.")
      return
    }
    if (emails.length > 5000) {
      setError("A campaign can contain up to 5,000 unique email addresses.")
      return
    }

    const delay = Number(delaySeconds)
    const limit = Number(hourlyLimit)
    if (!Number.isInteger(delay) || delay < 0 || delay > 86400) {
      setError("Delay must be between 0 and 86,400 seconds.")
      return
    }
    if (!Number.isInteger(limit) || limit < 1 || limit > 10000) {
      setError("Hourly limit must be between 1 and 10,000 emails.")
      return
    }

    setIsSubmitting(true)
    try {
      const result = await scheduleCampaign({
        senderId: senderId.trim(),
        name: subject.trim(),
        subject: subject.trim(),
        body,
        recipients: emails,
        startTime: new Date(startTime).toISOString(),
        delaySeconds: delay,
        hourlyLimit: limit,
        idempotencyKey: crypto.randomUUID(),
      })
      if (!result.success || !result.data) throw new Error(result.message || "The schedule request was not accepted.")
      onScheduled({
        id: result.data.campaign.id,
        subject,
        count: result.data.emailCount,
        startTime: result.data.campaign.startTime,
      })
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not schedule this campaign. Please try again.")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-6"
      onMouseDown={(event) => { if (event.target === event.currentTarget && !isSubmitting) onClose() }}
    >
      <section
        aria-labelledby="compose-title"
        aria-modal="true"
        className="max-h-[96svh] w-full overflow-y-auto rounded-t-2xl border bg-background shadow-2xl sm:max-w-2xl sm:rounded-2xl"
        role="dialog"
      >
        <div className="sticky top-0 z-10 flex items-start justify-between border-b bg-background px-5 py-4 sm:px-7">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">New campaign</p>
            <h2 id="compose-title" className="mt-1 text-xl font-semibold">Compose email</h2>
          </div>
          <Button type="button" variant="ghost" size="icon" aria-label="Close compose dialog" disabled={isSubmitting} onClick={onClose}>
            <XIcon aria-hidden="true" />
          </Button>
        </div>

        <form className="space-y-5 p-5 sm:p-7" onSubmit={handleSubmit}>
          <div>
            <label className={labelClass} htmlFor="campaign-sender">Send from</label>
            <select id="campaign-sender" disabled={!senderId} value={senderId ? "configured" : ""} className="h-9 w-full rounded-md border bg-muted/40 px-3 text-sm text-muted-foreground disabled:cursor-not-allowed disabled:opacity-60">
              <option value="">Sender selection is not available yet</option>
              {senderId && <option value="configured">Default sender connected</option>}
            </select>
            <p className={helperClass}>{senderId ? "Using the configured default sender." : "Sender management is not exposed by the backend yet. Campaign scheduling is disabled until a default sender is configured."}</p>
          </div>

          <div>
            <label className={labelClass} htmlFor="email-subject">Subject</label>
            <Input id="email-subject" value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={998} placeholder="A quick introduction" required />
          </div>

          <div>
            <label className={labelClass} htmlFor="email-body">Email body</label>
            <textarea id="email-body" className="min-h-36 w-full resize-y rounded-md border bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring" value={body} onChange={(event) => setBody(event.target.value)} placeholder="Write your email…" required />
          </div>

          <div>
            <label className={labelClass} htmlFor="lead-file">Email leads</label>
            <input ref={fileInput} id="lead-file" className="sr-only" type="file" accept=".csv,.txt,text/csv,text/plain" onChange={handleFileChange} />
            <button type="button" onClick={() => fileInput.current?.click()} className="flex w-full flex-col items-center justify-center rounded-xl border border-dashed bg-muted/30 px-4 py-6 text-center transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <FileCsvIcon aria-hidden="true" className="mb-2 size-6 text-muted-foreground" />
              <span className="text-sm font-medium">{fileName || "Choose a CSV or text file"}</span>
              <span className="mt-1 text-xs text-muted-foreground">We’ll detect and deduplicate addresses automatically</span>
            </button>
            {emails.length > 0 && (
              <div className="mt-3 flex items-center justify-between rounded-lg border px-3 py-2.5 text-sm">
                <span className="flex items-center gap-2"><UsersThreeIcon aria-hidden="true" /> Email addresses detected</span>
                <span className="font-semibold tabular-nums">{emails.length.toLocaleString()}</span>
              </div>
            )}
            {duplicates > 0 && <p className={helperClass}>{duplicates} duplicate address{duplicates === 1 ? " was" : "es were"} removed.</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <label className={labelClass} htmlFor="start-time">Start time</label>
              <Input id="start-time" type="datetime-local" value={startTime} onChange={(event) => setStartTime(event.target.value)} required />
            </div>
            <div>
              <label className={labelClass} htmlFor="email-delay">Delay (seconds)</label>
              <Input id="email-delay" type="number" min="0" max="86400" value={delaySeconds} onChange={(event) => setDelaySeconds(event.target.value)} required />
            </div>
            <div>
              <label className={labelClass} htmlFor="hourly-limit">Hourly limit</label>
              <Input id="hourly-limit" type="number" min="1" max="10000" value={hourlyLimit} onChange={(event) => setHourlyLimit(event.target.value)} required />
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-muted-foreground"><ClockIcon aria-hidden="true" /> Start time uses your local timezone.</div>
          {error && <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive" role="alert">{error}</p>}

          <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting || !senderId} title={!senderId ? "Configure NEXT_PUBLIC_DEFAULT_SENDER_ID to enable scheduling" : undefined}>
              {isSubmitting ? <><span className="size-3.5 animate-spin rounded-full border-2 border-current border-r-transparent" /> Scheduling…</> : "Schedule campaign"}
            </Button>
          </div>
        </form>
      </section>
    </div>
  )
}
