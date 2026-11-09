const EMAIL_PATTERN = /[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+/gi

export function parseEmailLeads(source: string) {
  const matches = source.match(EMAIL_PATTERN) ?? []
  const emails = [...new Set(matches.map((email) => email.trim().toLowerCase()))]
  return { emails, duplicates: matches.length - emails.length }
}
