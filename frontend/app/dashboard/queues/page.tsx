import { Suspense } from "react"
import { redirect } from "next/navigation"
import { connection } from "next/server"
import { QueueMonitor } from "@/components/dashboard/queue-monitor"
import { auth } from "@/lib/auth/server"
import { isQueueAdmin } from "@/lib/admin"

export default function QueueMonitorPage() {
  return <Suspense fallback={<main className="grid min-h-svh place-items-center text-sm text-muted-foreground">Loading queue monitor…</main>}><AuthenticatedQueueMonitor /></Suspense>
}

async function AuthenticatedQueueMonitor() {
  await connection()
  const { data: session } = await auth.getSession()
  if (!session?.user) redirect("/login")
  if (!session.user.emailVerified || !isQueueAdmin(session.user.email)) {
    return <main className="grid min-h-svh place-items-center bg-muted/35 p-6"><section className="max-w-md rounded-xl border bg-background p-7 text-center"><h1 className="text-lg font-semibold">Queue Monitor access unavailable</h1><p className="mt-2 text-sm text-muted-foreground">This page is restricted to configured administrators. Ask an administrator to add your verified email to the server-side ADMIN_EMAILS allowlist.</p></section></main>
  }
  return <QueueMonitor user={{ name: session.user.name || "ReachInbox user", email: session.user.email, image: session.user.image || null }} />
}
