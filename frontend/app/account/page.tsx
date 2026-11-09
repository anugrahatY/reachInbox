import { Suspense } from "react"
import { connection } from "next/server"
import { auth } from "@/lib/auth/server"
import { signOut } from "@/app/account/actions"

export default function AccountPage() {
  return (
    <Suspense fallback={<main className="grid min-h-svh place-items-center text-sm text-muted-foreground">Loading your account…</main>}>
      <AuthenticatedAccount />
    </Suspense>
  )
}

async function AuthenticatedAccount() {
  await connection()
  const { data: session } = await auth.getSession()

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-4 p-6">
      <h1 className="text-2xl font-bold">Welcome to reachInbox</h1>
      <p className="text-muted-foreground">Signed in as {session?.user.email}</p>
      <form action={signOut}>
        <button className="underline underline-offset-4" type="submit">Sign out</button>
      </form>
    </main>
  )
}
