"use server"

import { auth } from "@/lib/auth/server"
import { redirect } from "next/navigation"

type ActionState = { error: string } | null

export async function signInWithEmail(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { error } = await auth.signIn.email({
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
  })

  if (error) return { error: error.message || "Unable to sign in. Please try again." }
  redirect("/dashboard")
}

export async function signUpWithEmail(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const email = String(formData.get("email") ?? "")
  const name = String(formData.get("name") ?? "").trim()
  const password = String(formData.get("password") ?? "")

  if (!email || !name || !password) return { error: "Please complete all fields." }

  const { error } = await auth.signUp.email({ email, name, password })
  if (error) return { error: error.message || "Unable to create your account. Please try again." }
  redirect("/dashboard")
}
