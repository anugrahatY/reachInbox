"use client"

import Link from "next/link"
import { useActionState, useState } from "react"

import { signInWithEmail, signUpWithEmail } from "@/app/login/actions"
import { cn } from "cn"
import { authClient } from "@/lib/auth/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"

export function LoginForm({
  className,
  mode = "sign-in",
  ...props
}: React.ComponentProps<"div"> & { mode?: "sign-in" | "sign-up" }) {
  const action = mode === "sign-up" ? signUpWithEmail : signInWithEmail
  const [state, formAction, isPending] = useActionState(action, null)
  const [googleError, setGoogleError] = useState<string | null>(null)
  const [isGooglePending, setIsGooglePending] = useState(false)
  const isSignUp = mode === "sign-up"

  async function handleGoogleSignIn() {
    setGoogleError(null)
    setIsGooglePending(true)

    try {
      const { error } = await authClient.signIn.social({
        provider: "google",
        callbackURL: new URL("/dashboard", window.location.origin).toString(),
      })

      if (error) setGoogleError(error.message || "Unable to sign in with Google.")
    } catch (error) {
      setGoogleError(error instanceof Error ? error.message : "Unable to sign in with Google.")
    } finally {
      setIsGooglePending(false)
    }
  }

  return (
    <div className={cn("flex flex-col gap-6", className)} {...props}>
      <Card className="overflow-hidden p-0">
        <CardContent className="p-0">
          <form action={formAction} className="p-6 md:p-8">
            <FieldGroup>
              <div className="flex flex-col items-center gap-2 text-center">
                <h1 className="text-2xl font-bold">
                  {isSignUp ? "Create your account" : "Welcome back"}
                </h1>
                <p className="text-balance text-muted-foreground">
                  {isSignUp
                    ? "Get started with your reachInbox account"
                    : "Login to your reachInbox account"}
                </p>
              </div>
              {isSignUp && (
                <Field>
                  <FieldLabel htmlFor="name">Name</FieldLabel>
                  <Input id="name" name="name" autoComplete="name" placeholder="Jane Doe" required />
                </Field>
              )}
              <Field>
                <FieldLabel htmlFor="email">Email</FieldLabel>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="m@example.com"
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="password">Password</FieldLabel>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete={isSignUp ? "new-password" : "current-password"}
                  minLength={8}
                  required
                />
              </Field>
              {state?.error && (
                <p role="alert" className="text-sm text-destructive">
                  {state.error}
                </p>
              )}
              <Field>
                <Button type="submit" disabled={isPending}>
                  {isPending
                    ? isSignUp ? "Creating account…" : "Logging in…"
                    : isSignUp ? "Create account" : "Login"}
                </Button>
              </Field>
              <Field>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleGoogleSignIn}
                  disabled={isGooglePending}
                >
                  <span aria-hidden="true" className="font-bold text-base">G</span>
                  {isGooglePending ? "Connecting to Google…" : "Continue with Google"}
                </Button>
              </Field>
              {googleError && (
                <p role="alert" className="text-sm text-destructive">
                  {googleError}
                </p>
              )}
              <FieldDescription className="text-center">
                {isSignUp ? "Already have an account? " : "Don’t have an account? "}
                <Link href={isSignUp ? "/login" : "/signup"} className="underline underline-offset-4">
                  {isSignUp ? "Log in" : "Sign up"}
                </Link>
              </FieldDescription>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
