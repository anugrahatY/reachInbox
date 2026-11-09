import { LoginForm } from "@/components/login-form"

export default function SignUpPage() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center bg-muted p-6 md:p-10">
      <div className="w-full max-w-sm">
        <LoginForm mode="sign-up" />
      </div>
    </main>
  )
}
