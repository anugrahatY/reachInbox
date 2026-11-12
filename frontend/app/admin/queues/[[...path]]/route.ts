import { NextResponse, type NextRequest } from "next/server"
import { auth } from "@/lib/auth/server"
import { isQueueAdmin } from "@/lib/admin"

type RouteContext = { params: Promise<{ path?: string[] }> }

async function proxy(request: NextRequest, context: RouteContext) {
  const { data: session } = await auth.getSession()
  if (!session?.user) return NextResponse.json({ success: false, message: "Authentication required" }, { status: 401 })
  if (!session.user.emailVerified || !isQueueAdmin(session.user.email)) return NextResponse.json({ success: false, message: "Verified administrator access required" }, { status: 403 })

  const method = request.method.toUpperCase()
  if (!["GET", "HEAD"].includes(method) && request.headers.get("origin") !== new URL(request.url).origin) {
    return NextResponse.json({ success: false, message: "Invalid request origin" }, { status: 403 })
  }

  const apiBase = process.env.NEXT_PUBLIC_API_URL
  const username = process.env.BULL_BOARD_USER
  const password = process.env.BULL_BOARD_PASSWORD
  if (!apiBase || !username || !password) {
    return NextResponse.json({ success: false, message: "Queue dashboard is not configured" }, { status: 503 })
  }

  const { path = [] } = await context.params
  const target = new URL(`${apiBase.replace(/\/$/, "")}/admin/queues/${path.map(encodeURIComponent).join("/")}`)
  target.search = new URL(request.url).search
  const headers = new Headers({
    Authorization: `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`,
    Accept: request.headers.get("accept") ?? "*/*",
  })
  const contentType = request.headers.get("content-type")
  if (contentType) headers.set("Content-Type", contentType)

  try {
    const upstream = await fetch(target, {
      method,
      headers,
      ...(method === "GET" || method === "HEAD" ? {} : { body: await request.arrayBuffer() }),
      cache: "no-store",
      redirect: "manual",
    })
    const responseHeaders = new Headers()
    for (const header of ["content-type", "content-length", "content-disposition"]) {
      const value = upstream.headers.get(header)
      if (value) responseHeaders.set(header, value)
    }
    responseHeaders.set("Cache-Control", "no-store")
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders })
  } catch {
    return NextResponse.json({ success: false, message: "Could not reach the queue dashboard" }, { status: 502 })
  }
}

export const GET = proxy
export const HEAD = proxy
export const POST = proxy
export const PUT = proxy
export const PATCH = proxy
export const DELETE = proxy
