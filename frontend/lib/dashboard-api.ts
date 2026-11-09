export type ScheduleCampaignInput = {
  senderId: string
  name: string
  subject: string
  body: string
  recipients: string[]
  startTime: string
  delaySeconds: number
  hourlyLimit: number
  idempotencyKey: string
}

export type ScheduleCampaignResponse = {
  success: boolean
  message: string
  data?: {
    campaign: { id: string; status: string; startTime: string }
    emailCount: number
    duplicate: boolean
  }
  errors?: unknown
}

export type SentEmail = {
  emailId: string
  campaignId: string
  recipient: string
  subject: string
  body: string
  status: string
  sentAt: string | null
  scheduledAt: string
}

export type SearchEmailsResponse = {
  success: boolean
  data: { total: number; page: number; limit: number; results: SentEmail[] }
}

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000").replace(/\/$/, "")

async function readJson<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    const message =
      payload && typeof payload.message === "string"
        ? payload.message
        : `Request failed (${response.status})`
    throw new Error(message)
  }
  return payload as T
}

export async function scheduleCampaign(input: ScheduleCampaignInput) {
  const response = await fetch(`${API_BASE_URL}/api/campaigns`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  })
  return readJson<ScheduleCampaignResponse>(response)
}

export async function searchSentEmails(query: string) {
  const params = new URLSearchParams({ q: query, page: "1", limit: "20" })
  const response = await fetch(`${API_BASE_URL}/api/search/emails?${params}`)
  return readJson<SearchEmailsResponse>(response)
}
