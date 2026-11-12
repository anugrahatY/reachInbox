import { Suspense } from "react"
import { redirect } from "next/navigation"
import { connection } from "next/server"
import { Workspace } from "@/components/workspace";
import { auth } from "@/lib/auth/server"
import { isQueueAdmin } from "@/lib/admin"

export default function SettingsPage() {
  return <Suspense fallback={<main className="grid min-h-svh place-items-center text-sm text-muted-foreground">Loading settings…</main>}><AuthenticatedSettings /></Suspense>
}

async function AuthenticatedSettings() {
  await connection()
  const { data: session } = await auth.getSession()
  if (!session?.user) redirect("/login")
  return <Workspace
    settingsOnly
    initialUser={{
      name: session.user.name || "ReachInbox user",
      email: session.user.email,
      image: session.user.image || null,
    }}
    showQueueMonitor={session.user.emailVerified && isQueueAdmin(session.user.email)}
  />
}
