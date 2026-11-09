import { auth } from "@/lib/auth/server"
import { signOut } from "@/app/account/actions"

export default async function AccountPage() {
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
