"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, type Campaign, type EmailRow, type Sender } from "@/lib/api";
import { getAuthClient, isAuthConfigured } from "@/lib/auth";

type User = { name?: string; email?: string; image?: string | null };
type Section = "overview" | "campaigns" | "scheduled" | "sent" | "search";

function parseRecipients(raw: string) {
  const values = raw.split(/[\s,;]+/).filter(Boolean).map((value) => value.replace(/^['"]|['"]$/g, ""));
  const emailLike = values.filter((value) => value.includes("@"));
  const valid = [...new Set(emailLike.filter((value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)).map((value) => value.toLowerCase()))];
  return { valid, invalid: emailLike.filter((value) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) };
}
const when = (value: string) => new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

export function Workspace({ settingsOnly = false }: { settingsOnly?: boolean }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [section, setSection] = useState<Section>("overview");
  const [senders, setSenders] = useState<Sender[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [emails, setEmails] = useState<EmailRow[]>([]);
  const [compose, setCompose] = useState(false);
  const [rawRecipients, setRawRecipients] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [senderId, setSenderId] = useState("");
  const [startTime, setStartTime] = useState("");
  const [delaySeconds, setDelaySeconds] = useState(2);
  const [hourlyLimit, setHourlyLimit] = useState(100);
  const [query, setQuery] = useState("");
  const [searchRows, setSearchRows] = useState<EmailRow[]>([]);
  const [searched, setSearched] = useState(false);
  const [slack, setSlack] = useState<{ connected: boolean; teamName: string | null; channelId: string | null }>({ connected: false, teamName: null, channelId: null });
  const [channels, setChannels] = useState<{ id: string; name: string }[]>([]);
  const [channelId, setChannelId] = useState("");
  const [showSenderForm, setShowSenderForm] = useState(false);
  const [verifyingSenderId, setVerifyingSenderId] = useState<string | null>(null);
  const [senderVerification, setSenderVerification] = useState<{ senderId: string; success: boolean; message: string } | null>(null);
  const [senderForm, setSenderForm] = useState({ email: "", name: "", smtpHost: "", smtpPort: 587, smtpUsername: "", smtpPassword: "", hourlyLimit: 100, minDelaySeconds: 2 });
  const parsed = useMemo(() => parseRecipients(rawRecipients), [rawRecipients]);

  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      const [s, c, e] = await Promise.all([
        api<{ data: Sender[] }>("/api/dashboard/senders"),
        api<{ data: Campaign[] }>("/api/dashboard/campaigns"),
        api<{ data: EmailRow[] }>("/api/dashboard/emails?limit=100"),
      ]);
      setSenders(s.data); setCampaigns(c.data); setEmails(e.data);
      if (!senderId && s.data[0]) setSenderId(s.data[0].id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load dashboard"); }
    finally { setBusy(false); }
  }, [senderId]);

  const loadSlack = useCallback(async () => {
    try {
      const status = await api<{ connected: boolean; teamName: string | null; channelId: string | null }>("/api/slack/status");
      setSlack(status); setChannelId(status.channelId ?? "");
      if (status.connected) setChannels((await api<{ channels: { id: string; name: string }[] }>("/api/slack/channels")).channels);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load Slack settings"); }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const auth = getAuthClient();
        if (!auth) return;
        const result = await auth.adapter.getSession();
        if (!active) return;
        if (result.data?.user) {
          setUser(result.data.user);
          await refresh();
          if (settingsOnly) await loadSlack();
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to check your session");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [refresh, loadSlack, settingsOnly]);

  async function schedule(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    if (!parsed.valid.length || parsed.invalid.length) { setError("Enter valid recipient addresses and remove invalid values."); return; }
    if (parsed.valid.length > 5000) { setError("Campaigns support up to 5,000 recipients."); return; }
    if (new Date(startTime).getTime() < Date.now()) { setError("Choose a future start time."); return; }
    setBusy(true);
    try {
      await api("/api/campaigns", { method: "POST", body: JSON.stringify({ senderId, name: subject, subject, body, recipients: parsed.valid, startTime: new Date(startTime).toISOString(), delaySeconds, hourlyLimit, idempotencyKey: crypto.randomUUID() }) });
      setCompose(false); setRawRecipients(""); setSubject(""); setBody(""); setSuccessMessage(`Campaign scheduled for ${parsed.valid.length} recipient${parsed.valid.length === 1 ? "" : "s"}.`); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Campaign was not scheduled"); }
    finally { setBusy(false); }
  }

  async function runSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!query.trim()) return;
    setBusy(true); setError("");
    try { setSearchRows((await api<{ data: { results: EmailRow[] } }>(`/api/search/emails?q=${encodeURIComponent(query)}&page=1&limit=25`)).data.results); setSearched(true); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Search failed"); }
    finally { setBusy(false); }
  }
  async function slackConnect() {
    try { const result = await api<{ authorizeUrl: string }>("/api/slack/connect"); window.location.assign(result.authorizeUrl); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Slack connection failed"); }
  }
  async function createSender(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      await api("/api/dashboard/senders", { method: "POST", body: JSON.stringify(senderForm) });
      setSenderForm({ email: "", name: "", smtpHost: "", smtpPort: 587, smtpUsername: "", smtpPassword: "", hourlyLimit: 100, minDelaySeconds: 2 });
      setShowSenderForm(false); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Sender could not be saved"); }
    finally { setBusy(false); }
  }
  async function verifySender(senderId: string) {
    setVerifyingSenderId(senderId);
    setSenderVerification(null);
    try {
      const result = await api<{ success: boolean; message: string }>(`/api/dashboard/senders/${senderId}/verify`, { method: "POST" });
      setSenderVerification({ senderId, success: true, message: result.message });
    } catch (cause) {
      setSenderVerification({ senderId, success: false, message: cause instanceof Error ? cause.message : "SMTP verification failed." });
    } finally {
      setVerifyingSenderId(null);
    }
  }
  async function logout() { const auth = getAuthClient(); if (!auth) return; await auth.adapter.signOut(); setUser(null); router.refresh(); }
  async function login() {
    const auth = getAuthClient();
    if (!auth) { setError("Google sign-in is not configured. Set NEXT_PUBLIC_NEON_AUTH_URL in frontend/.env.local and restart the frontend."); return; }
    try { await auth.adapter.signIn.social({ provider: "google", callbackURL: window.location.origin }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Google sign-in could not start."); }
  }

  if (loading) return <main className="center-state">Loading your workspace…</main>;
  if (!user) return <main className="login-shell"><section className="login-card"><div className="brand-mark">R</div><p className="eyebrow">OUTREACH WORKSPACE</p><h1>Send thoughtful emails, at scale.</h1><p className="muted">Plan campaigns, schedule delivery, and see every message in one place.</p><button className="google-button" disabled={!isAuthConfigured()} onClick={() => void login()}><b>G</b> Continue with Google</button>{!isAuthConfigured() ? <p className="fine-print" role="status">Google sign-in needs setup. Set <code>NEXT_PUBLIC_NEON_AUTH_URL</code> in <code>frontend/.env.local</code> and restart the frontend.</p> : <p className="fine-print">Secured by Neon Auth.</p>}{error && <p className="alert" role="alert">{error}</p>}</section></main>;

  const sentCount = emails.filter((email) => email.status === "sent").length;
  const queuedCount = emails.filter((email) => ["scheduled", "processing"].includes(email.status)).length;
  const title = settingsOnly ? "Workspace settings" : ({ overview: "Good day", campaigns: "Campaigns", scheduled: "Scheduled emails", sent: "Sent emails", search: "Search emails" }[section]);
  const visibleEmails = section === "sent" ? emails.filter((row) => row.status === "sent") : emails.filter((row) => row.status === "scheduled" || row.status === "processing");

  return <div className="app-shell">
    <aside className="sidebar"><Link className="brand" href="/"><span className="brand-mark small">R</span>reach<span>Inbox</span></Link><p className="nav-label">WORKSPACE</p><nav aria-label="Main navigation">
      {(["overview", "campaigns", "scheduled", "sent", "search"] as Section[]).map((key) => <button key={key} className={`nav-item ${section === key && !settingsOnly ? "active" : ""}`} onClick={() => { setSection(key); if (settingsOnly) router.push("/"); }}>{({ overview: "▦", campaigns: "✉", scheduled: "◷", sent: "✓", search: "⌕" })[key]} <span>{({ overview: "Overview", campaigns: "Campaigns", scheduled: "Scheduled emails", sent: "Sent emails", search: "Email search" })[key]}</span></button>)}
      <Link className={`nav-item ${settingsOnly ? "active" : ""}`} href="/settings">⚙ <span>Settings</span></Link>
    </nav><div className="sidebar-bottom"><i /> Queue is ready</div></aside>
    <main className="main-panel"><header className="topbar"><div><p className="eyebrow">REACHINBOX / {settingsOnly ? "SETTINGS" : section.toUpperCase()}</p><h1>{title}<em>{!settingsOnly && section === "overview" ? "." : ""}</em></h1></div><div className="profile">{user.image ? <img src={user.image} alt="" /> : <span className="avatar-fallback">{(user.name ?? "U").slice(0, 1)}</span>}<div><b>{user.name ?? "ReachInbox user"}</b><small>{user.email}</small></div><button className="icon-button" title="Log out" aria-label="Log out" onClick={() => void logout()}>↗</button></div></header>
      {error && <div className="alert" role="alert">{error}<button onClick={() => setError("")} aria-label="Dismiss">×</button></div>}
      {successMessage && <div className="success-message" role="status">{successMessage}<button onClick={() => setSuccessMessage("")} aria-label="Dismiss">×</button></div>}
      {settingsOnly ? <><section className="settings-card"><div className="section-heading"><div><p className="eyebrow">INTEGRATIONS</p><h2>Slack notifications</h2><p className="muted">Get notified when an hourly limit pauses sending.</p></div><span className={`pill ${slack.connected ? "success" : ""}`}>{slack.connected ? "Connected" : "Not connected"}</span></div>
        {slack.connected ? <><p>Connected to <b>{slack.teamName ?? "Slack workspace"}</b></p><label>Notification channel<select value={channelId} onChange={(e) => setChannelId(e.target.value)}><option value="">Choose a channel</option>{channels.map((c) => <option key={c.id} value={c.id}>#{c.name}</option>)}</select></label><div className="inline-form"><button className="button secondary" disabled={!channelId || busy} onClick={async () => { setBusy(true); try { await api("/api/slack/channel", { method: "POST", body: JSON.stringify({ channelId }) }); await loadSlack(); } catch (e) { setError(e instanceof Error ? e.message : "Save failed"); } finally { setBusy(false); } }}>Save channel</button><button className="text-button danger" onClick={async () => { await api("/api/slack/disconnect", { method: "DELETE" }); setSlack({ connected: false, teamName: null, channelId: null }); setChannels([]); }}>Disconnect</button></div></> : <button className="button primary" onClick={() => void slackConnect()}>Connect Slack</button>}
        <p className="fine-print">Reconnect or change your channel any time.</p></section>
        <section className="settings-card"><div className="section-heading"><div><p className="eyebrow">SENDING ACCOUNTS</p><h2>Your senders</h2><p className="muted">SMTP passwords are encrypted before they are stored.</p></div><button className="button secondary" onClick={() => setShowSenderForm((value) => !value)}>{showSenderForm ? "Close" : "＋ Add sender"}</button></div>
          {!senders.length && <p className="muted">No senders have been added yet.</p>}{senders.map((sender) => <div key={sender.id} className="sender-entry"><div className="sender-row"><div className="sender-info"><b>{sender.name ?? sender.email}</b><span>{sender.email} · {sender.isActive ? "Active" : "Inactive"}</span></div><button type="button" className="button secondary" disabled={!sender.isActive || verifyingSenderId !== null} onClick={() => void verifySender(sender.id)}>{verifyingSenderId === sender.id ? "Verifying…" : "Verify SMTP"}</button></div>{senderVerification?.senderId === sender.id && <p className={`sender-verification ${senderVerification.success ? "success" : "failure"}`} role="status">{senderVerification.message}</p>}</div>)}
          {showSenderForm && <form className="compose-form" onSubmit={(e) => void createSender(e)}><label>Sender email<input type="email" required value={senderForm.email} onChange={(e) => setSenderForm({ ...senderForm, email: e.target.value })}/></label><label>Display name<input value={senderForm.name} onChange={(e) => setSenderForm({ ...senderForm, name: e.target.value })}/></label><div className="form-grid"><label>SMTP host<input required value={senderForm.smtpHost} onChange={(e) => setSenderForm({ ...senderForm, smtpHost: e.target.value })}/></label><label>SMTP port<input type="number" min={1} max={65535} value={senderForm.smtpPort} onChange={(e) => setSenderForm({ ...senderForm, smtpPort: Number(e.target.value) })}/></label><label>Username<input required value={senderForm.smtpUsername} onChange={(e) => setSenderForm({ ...senderForm, smtpUsername: e.target.value })}/></label></div><label>SMTP password<input type="password" required autoComplete="new-password" value={senderForm.smtpPassword} onChange={(e) => setSenderForm({ ...senderForm, smtpPassword: e.target.value })}/></label><div className="form-grid"><label>Hourly limit<input type="number" min={1} value={senderForm.hourlyLimit} onChange={(e) => setSenderForm({ ...senderForm, hourlyLimit: Number(e.target.value) })}/></label><label>Minimum delay (seconds)<input type="number" min={0} value={senderForm.minDelaySeconds} onChange={(e) => setSenderForm({ ...senderForm, minDelaySeconds: Number(e.target.value) })}/></label></div><button className="button primary" disabled={busy}>{busy ? "Saving…" : "Save sender"}</button></form>}
        </section></> : <div className="content-area">
        {section === "overview" && <><div className="welcome-row"><p className="muted">Here’s what’s happening with your outreach today.</p><button className="button primary" onClick={() => { setError(""); setCompose(true); }}>＋ Compose campaign</button></div><div className="stats-grid"><Stat label="Scheduled emails" value={queuedCount} icon="✉"/><Stat label="Sent emails" value={sentCount} icon="✓"/><Stat label="Campaigns" value={campaigns.length} icon="▤"/></div><section className="panel"><Heading eyebrow="YOUR OUTREACH" title="Recent campaigns" action="View all →" onAction={() => setSection("campaigns")}/><CampaignTable rows={campaigns.slice(0, 5)}/></section><section className="panel"><Heading eyebrow="LATEST ACTIVITY" title="Recent emails" action="View sent →" onAction={() => setSection("sent")}/><EmailTable rows={emails.slice(0, 6)}/></section></>}
        {section === "campaigns" && <section className="panel"><Heading eyebrow="ALL CAMPAIGNS" title="Campaign history"/><CampaignTable rows={campaigns}/></section>}
        {section === "scheduled" && <section className="panel"><Heading eyebrow="UPCOMING DELIVERY" title="Scheduled emails"/><EmailTable rows={visibleEmails}/></section>}
        {section === "sent" && <section className="panel"><Heading eyebrow="DELIVERY HISTORY" title="Sent emails"/><EmailTable rows={visibleEmails}/></section>}
        {section === "search" && <section className="panel"><Heading eyebrow="ELASTICSEARCH" title="Find an email"/><form className="search-form" onSubmit={(e) => void runSearch(e)}><input aria-label="Search emails" placeholder="Recipient, subject, or message" value={query} onChange={(e) => setQuery(e.target.value)}/><button className="button primary" disabled={busy}>Search</button></form>{searched ? <EmailTable rows={searchRows}/> : <Empty text="Search your email content and recipients."/>}</section>}
      </div>}
      <footer className="footer-note">Times use your local timezone. Campaign timestamps are stored in UTC.</footer>
    </main>

    {compose && <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setCompose(false); }}><section className="compose-modal" role="dialog" aria-modal="true" aria-labelledby="compose-title"><div className="modal-heading"><div><p className="eyebrow">NEW OUTREACH</p><h2 id="compose-title">Compose campaign</h2></div><button className="icon-button" aria-label="Close" onClick={() => setCompose(false)}>×</button></div><form className="compose-form" onSubmit={(e) => void schedule(e)}>
      <label>Sender<select required value={senderId} onChange={(e) => setSenderId(e.target.value)}><option value="">Choose an active sender</option>{senders.filter((s) => s.isActive).map((s) => <option key={s.id} value={s.id}>{s.name ? `${s.name} · ` : ""}{s.email}</option>)}</select></label>{!senders.length && <p className="warning">No sender is configured for this account yet.</p>}
      <label>Subject<input required maxLength={998} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="A clear, personal subject"/></label><label>Email body<textarea required rows={5} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write your message…"/></label>
      <label>Recipients <small>Paste addresses or upload CSV / text</small><textarea required rows={4} value={rawRecipients} onChange={(e) => setRawRecipients(e.target.value)} placeholder="alex@example.com, sam@example.com"/></label><div className="recipient-tools"><label className="file-button">Upload recipients<input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={async (e) => { const file = e.target.files?.[0]; if (file) setRawRecipients(await file.text()); }}/></label><span>{parsed.valid.length} valid{parsed.invalid.length ? ` · ${parsed.invalid.length} invalid` : ""}</span></div>{parsed.invalid.length > 0 && <p className="warning">Invalid: {parsed.invalid.slice(0, 4).join(", ")}</p>}
      <div className="form-grid"><label>Start time (local)<input required type="datetime-local" value={startTime} onChange={(e) => setStartTime(e.target.value)}/></label><label>Min delay (seconds)<input type="number" min={0} max={86400} value={delaySeconds} onChange={(e) => setDelaySeconds(Number(e.target.value))}/></label><label>Hourly limit<input type="number" min={1} max={10000} value={hourlyLimit} onChange={(e) => setHourlyLimit(Number(e.target.value))}/></label></div><div className="modal-actions"><button type="button" className="button secondary" onClick={() => setCompose(false)}>Cancel</button><button className="button primary" disabled={busy || !parsed.valid.length || parsed.invalid.length > 0 || !senderId}>{busy ? "Scheduling…" : `Schedule ${parsed.valid.length || ""} emails`}</button></div>
    </form></section></div>}
  </div>;
}

function Stat({ label, value, icon }: { label: string; value: number; icon: string }) { return <article className="stat-card"><span className="stat-icon">{icon}</span><p>{label}</p><strong>{value}</strong><small>in your workspace</small></article>; }
function Heading({ eyebrow, title, action, onAction }: { eyebrow: string; title: string; action?: string; onAction?: () => void }) { return <div className="section-heading"><div><p className="eyebrow">{eyebrow}</p><h2>{title}</h2></div>{action && <button className="text-button" onClick={onAction}>{action}</button>}</div>; }
function CampaignTable({ rows }: { rows: Campaign[] }) { if (!rows.length) return <Empty text="No campaigns yet. Compose one to get started."/>; return <div className="table-wrap"><table><thead><tr><th>CAMPAIGN</th><th>SENDER</th><th>RECIPIENTS</th><th>STARTS</th><th>STATUS</th></tr></thead><tbody>{rows.map(({ campaign, senderEmail, totalEmails }) => <tr key={campaign.id}><td><b>{campaign.name ?? campaign.subject}</b><small>{campaign.subject}</small></td><td>{senderEmail}</td><td>{totalEmails}</td><td>{when(campaign.startTime)}</td><td><span className="pill">{campaign.status}</span></td></tr>)}</tbody></table></div>; }
function EmailTable({ rows }: { rows: EmailRow[] }) { if (!rows.length) return <Empty text="Nothing to show yet."/>; return <div className="table-wrap"><table><thead><tr><th>RECIPIENT</th><th>SUBJECT</th><th>CAMPAIGN</th><th>WHEN</th><th>STATUS</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td>{row.recipient}</td><td><b>{row.subject}</b>{row.error && <small className="danger">{row.error}</small>}</td><td>{row.campaignName ?? "—"}</td><td>{when(row.sentAt ?? row.scheduledAt)}</td><td><span className={`pill ${row.status === "sent" ? "success" : ""}`}>{row.status}</span></td></tr>)}</tbody></table></div>; }
function Empty({ text }: { text: string }) { return <div className="empty-state"><span>✳</span>{text}</div>; }
