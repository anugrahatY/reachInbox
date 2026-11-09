"use client"

import { useMemo, useState, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import {
  ArrowClockwiseIcon,
  CalendarDotsIcon,
  CheckCircleIcon,
  EnvelopeSimpleIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  SignOutIcon,
} from "@phosphor-icons/react"

import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ComposeDialog } from "@/components/dashboard/compose-dialog"
import { searchSentEmails, type SentEmail } from "@/lib/dashboard-api"
import { signOut } from "@/app/account/actions"

type User = { name: string; email: string; image: string | null }
type ScheduledCampaign = { id: string; subject: string; count: number; startTime: string }

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "RI"
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(date))
}

function EmptyState({ icon, title, detail }: { icon: React.ReactNode; title: string; detail: string }) {
  return (
    <div className="flex min-h-64 flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-4 flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">{icon}</div>
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{detail}</p>
    </div>
  )
}

export function DashboardApp({ user }: { user: User }) {
  const router = useRouter()
  const [isComposeOpen, setIsComposeOpen] = useState(false)
  const [scheduled, setScheduled] = useState<ScheduledCampaign[]>([])
  const [query, setQuery] = useState("")
  const [sentEmails, setSentEmails] = useState<SentEmail[]>([])
  const [searchError, setSearchError] = useState<string | null>(null)
  const [isSearching, setIsSearching] = useState(false)
  const [searched, setSearched] = useState(false)
  const [searchTotal, setSearchTotal] = useState(0)

  const scheduledRecipientCount = useMemo(
    () => scheduled.reduce((total, campaign) => total + campaign.count, 0),
    [scheduled],
  )

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = query.trim()
    if (!value) return
    setSearchError(null)
    setIsSearching(true)
    setSearched(true)
    try {
      const response = await searchSentEmails(value)
      const results = response.data.results.filter((email) => email.status === "sent")
      setSentEmails(results)
      setSearchTotal(response.data.total)
    } catch (caught) {
      setSearchError(caught instanceof Error ? caught.message : "Search failed. Please try again.")
      setSentEmails([])
      setSearchTotal(0)
    } finally {
      setIsSearching(false)
    }
  }

  function addScheduledCampaign(campaign: ScheduledCampaign) {
    setScheduled((current) => [campaign, ...current])
    router.refresh()
  }

  return (
    <main className="min-h-svh bg-muted/35 text-foreground">
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link href="/dashboard" className="flex shrink-0 items-center gap-2.5" aria-label="ReachInbox dashboard">
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <EnvelopeSimpleIcon weight="bold" aria-hidden="true" />
            </span>
            <span className="text-base font-semibold tracking-tight">reachInbox</span>
          </Link>

          <div className="flex min-w-0 items-center gap-3">
            <div className="hidden min-w-0 text-right sm:block">
              <p className="truncate text-sm font-medium">{user.name}</p>
              <p className="truncate text-xs text-muted-foreground">{user.email}</p>
            </div>
            <Avatar className="size-9 border">
              <AvatarImage src={user.image ?? undefined} alt={user.name} />
              <AvatarFallback>{initials(user.name)}</AvatarFallback>
            </Avatar>
            <form action={signOut}>
              <Button type="submit" variant="outline" size="sm" className="gap-2">
                <SignOutIcon aria-hidden="true" />
                <span className="hidden sm:inline">Log out</span>
              </Button>
            </form>
          </div>
        </div>
        <div className="border-t bg-muted/20 sm:hidden">
          <div className="mx-auto max-w-7xl px-4 py-2 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">{user.name}</span><span className="mx-2">·</span>{user.email}
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <section className="mb-7 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">Your workspace</p>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Email campaigns</h1>
            <p className="mt-2 text-sm text-muted-foreground">Plan, schedule, and keep track of your email outreach.</p>
          </div>
          <Button onClick={() => setIsComposeOpen(true)} className="gap-2 self-start sm:self-auto">
            <PlusIcon aria-hidden="true" weight="bold" /> Compose New Email
          </Button>
        </section>

        <div className="mb-6 grid gap-3 sm:grid-cols-2">
          <div className="flex items-center gap-3 rounded-xl border bg-background p-4">
            <span className="flex size-10 items-center justify-center rounded-lg bg-muted"><CalendarDotsIcon aria-hidden="true" /></span>
            <div><p className="text-xl font-semibold tabular-nums">{scheduled.length}</p><p className="text-xs text-muted-foreground">Scheduled this session</p></div>
          </div>
          <div className="flex items-center gap-3 rounded-xl border bg-background p-4">
            <span className="flex size-10 items-center justify-center rounded-lg bg-muted"><CheckCircleIcon aria-hidden="true" /></span>
            <div><p className="text-xl font-semibold tabular-nums">{scheduledRecipientCount.toLocaleString()}</p><p className="text-xs text-muted-foreground">Recipients queued this session</p></div>
          </div>
        </div>

        <Tabs defaultValue="scheduled" className="gap-0">
          <div className="flex flex-col justify-between gap-4 border-b sm:flex-row sm:items-center">
            <TabsList variant="line" className="h-10 w-full justify-start gap-5 p-0 sm:w-auto">
              <TabsTrigger value="scheduled" className="flex-none px-1 text-sm">Scheduled Emails</TabsTrigger>
              <TabsTrigger value="sent" className="flex-none px-1 text-sm">Sent Emails</TabsTrigger>
            </TabsList>
            <p className="pb-2 text-xs text-muted-foreground sm:pb-0">Campaign activity</p>
          </div>

          <TabsContent value="scheduled" className="mt-0">
            <div className="overflow-hidden rounded-b-xl border border-t-0 bg-background">
              <div className="flex items-center justify-between border-b px-5 py-3">
                <p className="text-sm font-medium">Scheduled campaign queue</p>
                <Button type="button" size="sm" variant="outline" disabled title="Campaign history endpoint is not available yet">
                  <ArrowClockwiseIcon aria-hidden="true" /> Refresh
                </Button>
              </div>
              <div className="hidden grid-cols-[minmax(0,1fr)_110px_170px_110px] gap-4 border-b bg-muted/30 px-5 py-3 text-xs font-medium text-muted-foreground sm:grid">
                <span>Campaign</span><span>Recipients</span><span>Starts</span><span>Status</span>
              </div>
              {scheduled.length === 0 ? (
                <div className="opacity-75">
                  <EmptyState
                    icon={<CalendarDotsIcon aria-hidden="true" className="size-5" />}
                    title="No scheduled emails to show"
                    detail="Campaign history will appear here when the backend list endpoint is connected. You can still compose a campaign when a default sender is configured."
                  />
                </div>
              ) : scheduled.map((campaign) => (
                <div key={campaign.id} className="grid gap-2 border-b px-5 py-4 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_110px_170px_110px] sm:items-center sm:gap-4">
                  <div className="min-w-0"><p className="truncate text-sm font-medium">{campaign.subject}</p><p className="mt-1 truncate text-xs text-muted-foreground">{campaign.id}</p></div>
                  <Badge variant="secondary">{campaign.count}</Badge>
                  <span className="text-sm text-muted-foreground">{formatDate(campaign.startTime)}</span>
                  <Badge variant="outline">Scheduled</Badge>
                </div>
              ))}
              {scheduled.length > 0 && <p className="border-t bg-muted/20 px-5 py-2 text-xs text-muted-foreground">Recent schedules are shown for this session. Persistent campaign history is not available in the current backend.</p>}
            </div>
          </TabsContent>

          <TabsContent value="sent" className="mt-0">
            <form onSubmit={handleSearch} className="flex flex-col gap-2 border-b py-4 sm:flex-row">
              <div className="relative flex-1">
                <MagnifyingGlassIcon aria-hidden="true" className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input aria-label="Search sent emails" className="h-10 w-full rounded-md border bg-background pl-9 pr-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by recipient, subject, or body" />
              </div>
              <Button type="submit" variant="outline" className="gap-2" disabled={isSearching || !query.trim()}>
                {isSearching ? <span className="size-3.5 animate-spin rounded-full border-2 border-current border-r-transparent" /> : <MagnifyingGlassIcon aria-hidden="true" />}
                {isSearching ? "Searching…" : "Search emails"}
              </Button>
              {searched && <Button type="button" variant="ghost" aria-label="Clear sent email search" onClick={() => { setQuery(""); setSentEmails([]); setSearched(false); setSearchError(null) }}><ArrowClockwiseIcon aria-hidden="true" /></Button>}
            </form>
            {searchError ? (
              <EmptyState icon={<MagnifyingGlassIcon aria-hidden="true" className="size-5" />} title="Could not load sent emails" detail={searchError} />
            ) : !searched ? (
              <div className="opacity-75">
                <EmptyState icon={<EnvelopeSimpleIcon aria-hidden="true" className="size-5" />} title="Search to view sent emails" detail="Search by recipient, subject, or message body to find sent mail in the connected archive." />
              </div>
            ) : sentEmails.length === 0 ? (
              <EmptyState icon={<EnvelopeSimpleIcon aria-hidden="true" className="size-5" />} title="No sent emails found" detail={`No sent emails matched “${query.trim()}”. Try another recipient or keyword.`} />
            ) : (
              <div className="overflow-hidden rounded-b-xl border border-t-0 bg-background">
                <div className="flex items-center justify-between border-b bg-muted/20 px-5 py-3 text-xs text-muted-foreground"><span>{searchTotal} matching sent email{searchTotal === 1 ? "" : "s"}</span><span>Showing up to 20</span></div>
                <div className="hidden grid-cols-[minmax(0,1fr)_180px_110px] gap-4 border-b bg-muted/30 px-5 py-3 text-xs font-medium text-muted-foreground sm:grid">
                  <span>Email</span><span>Sent</span><span>Status</span>
                </div>
                <div className="divide-y">
                  {sentEmails.map((email) => (
                    <article key={email.emailId} className="grid gap-2 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_180px_110px] sm:items-center">
                      <div className="min-w-0"><p className="truncate text-sm font-medium">{email.subject}</p><p className="mt-1 truncate text-sm text-muted-foreground">To {email.recipient}</p></div>
                      <time className="text-xs text-muted-foreground" dateTime={email.sentAt ?? email.scheduledAt}>{formatDate(email.sentAt ?? email.scheduledAt)}</time>
                      <Badge variant="secondary">Sent</Badge>
                    </article>
                  ))}
                </div>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>

      {isComposeOpen && <ComposeDialog onClose={() => setIsComposeOpen(false)} onScheduled={addScheduledCampaign} />}
    </main>
  )
}
