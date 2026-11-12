"use client"

import { useEffect, useState } from "react"
import { XIcon } from "@phosphor-icons/react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"

type CampaignMessage = {
  id: string
  name: string | null
  subject: string
  body: string
  status: string
  startTime: string
}

export function CampaignMessageDialog({ campaignId, onClose }: { campaignId: string; onClose: () => void }) {
  const [campaign, setCampaign] = useState<CampaignMessage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    setLoading(true)
    api<{ success: boolean; data: CampaignMessage }>(`/api/dashboard/campaigns/${encodeURIComponent(campaignId)}`)
      .then((result) => { if (active) setCampaign(result.data) })
      .catch((caught: unknown) => { if (active) setError(caught instanceof Error ? caught.message : "Could not load campaign message.") })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [campaignId])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose()
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4 sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section role="dialog" aria-modal="true" aria-labelledby="campaign-message-title" className="theme-scrollbar max-h-[90svh] w-full max-w-2xl overflow-y-auto rounded-xl border bg-background shadow-2xl">
        <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b bg-background px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">Campaign email</p>
            <h2 id="campaign-message-title" className="mt-1 truncate text-lg font-semibold">{campaign?.name || "Message preview"}</h2>
          </div>
          <Button type="button" variant="ghost" size="icon" aria-label="Close message preview" onClick={onClose}><XIcon /></Button>
        </header>
        <div className="space-y-4 p-5 sm:p-6">
          {loading ? <p className="text-sm text-muted-foreground">Loading campaign message…</p> : error ? <p role="alert" className="text-sm text-destructive">{error}</p> : campaign ? <>
            <div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Subject</p><p className="mt-1 text-sm font-medium">{campaign.subject}</p></div>
            <div><p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Email body</p><div className="max-h-[55svh] overflow-y-auto rounded-lg border p-4 text-sm leading-6"><p className="whitespace-pre-wrap break-words">{campaign.body}</p></div></div>
          </> : null}
        </div>
      </section>
    </div>
  )
}
