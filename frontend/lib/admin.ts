export function isQueueAdmin(email: string | null | undefined) {
  if (!email) return false
  const admins = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)
  return admins.length > 0 && admins.includes(email.trim().toLowerCase())
}
