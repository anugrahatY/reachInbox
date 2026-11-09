import { redirect } from "next/navigation"

import { DashboardApp } from "@/components/dashboard/dashboard-app"
import { auth } from "@/lib/auth/server"

export default async function DashboardPage() {
  const { data: session } = await auth.getSession()
  if (!session?.user) redirect("/login")

  return (
    <DashboardApp
      user={{
        name: session.user.name || "ReachInbox user",
        email: session.user.email,
        image: session.user.image || null,
      }}
    />
  )
}
