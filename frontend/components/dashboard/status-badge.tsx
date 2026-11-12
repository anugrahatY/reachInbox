type Tone = "success" | "pending" | "progress" | "danger" | "delayed" | "neutral"

function toneFor(status: string): Tone {
  const value = status.trim().toLowerCase()
  if (["sent", "completed", "success", "succeeded"].includes(value)) return "success"
  if (["scheduled", "pending", "waiting", "queued"].includes(value)) return "pending"
  if (["processing", "active", "sending", "in progress", "in_progress"].includes(value)) return "progress"
  if (["failed", "bounced", "error"].includes(value)) return "danger"
  if (value === "delayed") return "delayed"
  return "neutral"
}

function formatStatus(status: string) {
  return status.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase())
}

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return (
    <span className={`status-badge status-badge-${toneFor(status)}`}>
      <span className="status-badge-dot" aria-hidden="true" />
      {label ?? formatStatus(status)}
    </span>
  )
}
