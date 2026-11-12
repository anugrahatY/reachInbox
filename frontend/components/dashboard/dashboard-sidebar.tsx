"use client"

import Link from "next/link"
import Image from "next/image"
import { usePathname } from "next/navigation"
import { EnvelopeSimpleIcon, GaugeIcon, GearSixIcon, SignOutIcon } from "@phosphor-icons/react"
import { cn } from "cn"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { signOut } from "@/app/account/actions"

const links = [
  { href: "/dashboard", label: "Campaigns", icon: EnvelopeSimpleIcon },
  { href: "/dashboard/queues", label: "Queue Monitor", icon: GaugeIcon },
  { href: "/settings", label: "Settings", icon: GearSixIcon },
]

type SidebarUser = { name: string; email: string; image: string | null }

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "RI"
}

export function DashboardSidebar({ showQueueMonitor = false, user }: { showQueueMonitor?: boolean; user: SidebarUser }) {
  const pathname = usePathname()
  const visibleLinks = links.filter(({ href }) => href !== "/dashboard/queues" || showQueueMonitor)
  return (
    <aside className="z-30 border-b bg-background px-4 py-3 lg:fixed lg:inset-y-0 lg:left-0 lg:w-64 lg:border-r lg:border-b-0 lg:px-4 lg:py-6">
      <div className="flex flex-col gap-3 lg:h-full lg:gap-8">
        <div className="flex items-center justify-between gap-3 lg:block">
          <Link href="/dashboard" className="flex shrink-0 items-center gap-2.5" aria-label="ReachInbox dashboard">
            <span className="logo-banner block h-12 w-40 overflow-hidden rounded-md px-2 sm:h-14 sm:w-48 lg:h-16 lg:w-full">
              <Image src="/ReachInbox_Logo.png" alt="ReachInbox" width={2172} height={724} priority className="h-full w-full object-cover object-center" />
            </span>
          </Link>
          <div className="flex min-w-0 items-center gap-2 lg:hidden">
            <Avatar className="size-8 border"><AvatarImage src={user.image ?? undefined} alt={user.name} /><AvatarFallback>{initials(user.name)}</AvatarFallback></Avatar>
            <span className="hidden min-w-0 text-right sm:block"><span className="block truncate text-xs font-medium">{user.name}</span><span className="block max-w-40 truncate text-[11px] text-muted-foreground">{user.email}</span></span>
            <form action={signOut}><Button type="submit" variant="ghost" size="icon-sm" aria-label="Log out"><SignOutIcon /></Button></form>
          </div>
        </div>

        <nav aria-label="Main navigation" className="flex gap-1 overflow-x-auto lg:flex-col lg:gap-1">
          {visibleLinks.map(({ href, label, icon: Icon }) => {
            const active = href === "/dashboard" ? pathname === href : pathname.startsWith(href)
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cn(
                "inline-flex h-9 shrink-0 items-center gap-2 rounded-md px-3 text-sm transition-colors hover:bg-muted",
                active ? "bg-muted font-medium text-foreground" : "text-muted-foreground",
              )}>
                <Icon className="size-4" aria-hidden="true" />{label}
              </Link>
            )
          })}
        </nav>

        <div className="mt-auto hidden items-center gap-3 border-t pt-4 lg:flex">
          <Avatar className="size-9 shrink-0 border"><AvatarImage src={user.image ?? undefined} alt={user.name} /><AvatarFallback>{initials(user.name)}</AvatarFallback></Avatar>
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{user.name}</p><p className="truncate text-xs text-muted-foreground">{user.email}</p></div>
          <form action={signOut}><Button type="submit" variant="ghost" size="icon-sm" aria-label="Log out" title="Log out"><SignOutIcon /></Button></form>
        </div>
      </div>
    </aside>
  )
}
