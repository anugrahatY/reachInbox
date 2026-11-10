import { api } from "@/lib/api"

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
  id: string
  campaignId: string
  campaignName: string | null
  senderEmail: string
  recipient: string
  subject: string
  status: string
  sentAt: string | null
  scheduledAt: string
  error: string | null
}

export type SearchEmailsResponse = {
  success: boolean
  data: { total: number; page: number; limit: number; results: SentEmail[] }
}

export async function scheduleCampaign(input: ScheduleCampaignInput) {
  return api<ScheduleCampaignResponse>("/api/campaigns", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function searchSentEmails(query: string, page = 1) {
  const params = new URLSearchParams({ q: query, page: String(page), limit: "20" })
  return api<SearchEmailsResponse>(`/api/search/emails?${params}`)
}
