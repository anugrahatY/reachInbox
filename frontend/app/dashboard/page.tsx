import { Suspense } from "react"
import { redirect } from "next/navigation"
import { connection } from "next/server"

import { DashboardApp } from "@/components/dashboard/dashboard-app"
import { auth } from "@/lib/auth/server"
import { isQueueAdmin } from "@/lib/admin"

export default function DashboardPage() {
  return (
    <Suspense fallback={<main className="grid min-h-svh place-items-center text-sm text-muted-foreground">Loading your workspace…</main>}>
      <AuthenticatedDashboard />
    </Suspense>
  )
}

async function AuthenticatedDashboard() {
  await connection()
  const { data: session } = await auth.getSession()
  if (!session?.user) redirect("/login")

  return (
    <DashboardApp
      user={{
        name: session.user.name || "ReachInbox user",
        email: session.user.email,
        image: session.user.image || null,
        isQueueAdmin: session.user.emailVerified && isQueueAdmin(session.user.email),
      }}
    />
  )
}
