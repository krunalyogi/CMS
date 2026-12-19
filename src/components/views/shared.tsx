"use client";

import { BellOff, CheckCheck, KeyRound, Laptop, Megaphone, MonitorSmartphone, Plane, Plus, Smartphone, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Badge, Card, CardHeader, PageHeader, cx, type Tone } from "@/components/ui/card";
import { Btn, Callout, Empty, Field, Input, Modal, Select, Textarea, done, toast } from "@/components/ui/kit";
import { useDemo } from "@/lib/domain/core";
import { auth, devices } from "@/lib/domain/actions-attendance";
import { announcements, canTarget, leaves, notifications } from "@/lib/domain/actions-academic";
import { createDeviceKey, deviceKeySupported, hasDeviceKey, removeDeviceKey } from "@/lib/domain/device-key";
import { DEMO_TODAY, fmtDate, fmtDateTime } from "@/lib/domain/dates";
import { liveApi } from "@/lib/live/client";
import { audienceMatches, byId, coordinatedSections, coordinatorOf, currentSectionOf, describeAudience, nameOf, sectionLabel } from "@/lib/domain/rules";
import type { Audience, AudienceScope, DemoState, Role, User } from "@/lib/domain/types";

/** The portal frame only renders views for a signed-in user of the right role, so `me` is always present. */
export function useCtx(): { d: DemoState; me: User } {
  const d = useDemo();
  return { d, me: byId(d.users, d.currentUserId)! };
}
export const LEAVE_TONE: Record<string, Tone | "gray"> = { PENDING: "amber", APPROVED: "green", REJECTED: "red", CANCELLED: "gray" };
export const titleCase = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ");

/* ───────────── notifications ───────────── */
export function NotificationsView({ role }: { role: Role }) {
  const { d, me } = useCtx();
  const mine = d.notifications.filter((n) => n.userId === me.id);
  const unread = mine.filter((n) => !n.read).length;
  return (
    <>
      <PageHeader title="Notifications" subtitle={unread ? `${unread} unread` : "You are all caught up."}>
        <Btn variant="secondary" disabled={!unread} onClick={() => done(notifications.readAll(), "All marked as read.")}><CheckCheck aria-hidden className="size-4" />Mark all as read</Btn>
      </PageHeader>
      <Card>
        {mine.length === 0 ? (
          <Empty icon={BellOff} title="No notifications yet">Approvals, marks, classes and announcements will show up here.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {mine.map((n) => (
              <li key={n.id} className="flex items-start gap-3 py-3">
                <span aria-hidden className={cx("mt-1.5 size-2.5 shrink-0 rounded-full", n.read ? "bg-line" : "bg-primary")} />
                <div className="min-w-0 flex-1">
                  <p className={cx("leading-5", n.read ? "font-medium" : "font-semibold")}>{n.title}{n.read ? null : <span className="sr-only"> (unread)</span>}</p>
                  <p className="text-muted">{n.body}</p>
                  <p className="mt-0.5 text-xs text-muted">{fmtDateTime(n.createdAt)}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center">
                  {n.href && n.href !== `/${role}/notifications` ? <Link href={n.href} onClick={() => notifications.read(n.id)} className="inline-flex min-h-9 items-center rounded-lg px-2.5 text-[13px] font-semibold text-link hover:bg-primary-soft">Open</Link> : null}
                  {!n.read ? <Btn size="sm" variant="ghost" onClick={() => notifications.read(n.id)}>Mark read</Btn> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

/* ───────────── announcements ───────────── */
function ComposeAnnouncement({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { d, me } = useCtx();
  const taught = new Set(d.slots.filter((s) => s.teacherId === me.id).map((s) => s.sectionId));
  coordinatedSections(d, me.id).forEach((s) => taught.add(s));
  const sections = d.sections.filter((s) => (me.role === "teacher" ? taught.has(s.id) : me.role === "hod" ? byId(d.programs, s.programId)?.deptId === me.deptId : true));
  const programs = d.programs.filter((p) => me.role !== "hod" || p.deptId === me.deptId);
  const scopes: AudienceScope[] = me.role === "teacher" ? ["SECTION"] : me.role === "hod" ? ["DEPARTMENT", "PROGRAM", "SECTION"] : ["INSTITUTION", "DEPARTMENT", "PROGRAM", "ACADEMIC_YEAR", "SEMESTER", "SECTION"];
  const [scope, setScope] = useState<AudienceScope>(scopes[0]!);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [sectionId, setSectionId] = useState(sections[0]?.id ?? "");
  const [deptId, setDeptId] = useState(me.deptId ?? d.departments[0]?.id ?? "");
  const [programId, setProgramId] = useState(programs[0]?.id ?? "");
  const [yearId, setYearId] = useState(d.years.find((y) => y.current)?.id ?? "");
  const [semester, setSemester] = useState(5);
  const [roles, setRoles] = useState<Role[]>(["student"]);
  const toggle = (r: Role) => setRoles((x) => (x.includes(r) ? x.filter((y) => y !== r) : [...x, r]));
  const audience: Audience = { scope, roles, ...(scope === "DEPARTMENT" ? { deptId } : {}), ...(scope === "PROGRAM" ? { programId } : {}), ...(scope === "ACADEMIC_YEAR" ? { yearId } : {}), ...(scope === "SEMESTER" ? { semester, programId } : {}), ...(scope === "SECTION" ? { sectionId } : {}) };
  const blocked = canTarget(d, me, audience);
  const SCOPE_LABEL: Record<AudienceScope, string> = { INSTITUTION: "Whole institution", DEPARTMENT: "A department", PROGRAM: "A program", ACADEMIC_YEAR: "An academic year", SEMESTER: "A semester", SECTION: "A section" };
  function send() {
    const r = announcements.publish({ title, body, audience });
    if (done(r)) {
      setTitle("");
      setBody("");
      onClose();
    }
  }
  return (
    <Modal open={open} onClose={onClose} title="New announcement">
      <div className="space-y-4">
        <Field label="Who is it for?">
          <Select value={scope} onChange={(e) => setScope(e.target.value as AudienceScope)}>
            {scopes.map((s) => <option key={s} value={s}>{SCOPE_LABEL[s]}</option>)}
          </Select>
        </Field>
        {scope === "DEPARTMENT" ? <Field label="Department"><Select value={deptId} onChange={(e) => setDeptId(e.target.value)} disabled={me.role === "hod"}>{d.departments.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field> : null}
        {scope === "PROGRAM" || scope === "SEMESTER" ? <Field label="Program"><Select value={programId} onChange={(e) => setProgramId(e.target.value)}>{programs.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</Select></Field> : null}
        {scope === "ACADEMIC_YEAR" ? <Field label="Academic year"><Select value={yearId} onChange={(e) => setYearId(e.target.value)}>{d.years.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</Select></Field> : null}
        {scope === "SEMESTER" ? <Field label="Semester"><Select value={semester} onChange={(e) => setSemester(Number(e.target.value))}>{[1, 2, 3, 4, 5, 6, 7, 8].map((x) => <option key={x} value={x}>Semester {x}</option>)}</Select></Field> : null}
        {scope === "SECTION" ? (
          sections.length ? <Field label="Section"><Select value={sectionId} onChange={(e) => setSectionId(e.target.value)}>{sections.map((x) => <option key={x.id} value={x.id}>{sectionLabel(d, x.id)}</option>)}</Select></Field> : <Callout tone="warn">You do not teach or coordinate any section yet.</Callout>
        ) : null}
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium">Recipients</legend>
          <div className="flex flex-wrap gap-2">
            {(["student", "teacher", "hod"] as Role[]).filter((r) => me.role === "admin" || r === "student" || (me.role === "hod" && r === "teacher")).map((r) => (
              <label key={r} className={cx("flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3", roles.includes(r) ? "border-primary bg-primary-soft" : "border-line")}>
                <input type="checkbox" checked={roles.includes(r)} onChange={() => toggle(r)} className="size-4 accent-[#1f55e0]" />
                {r === "hod" ? "HODs" : `${titleCase(r)}s`}
              </label>
            ))}
          </div>
        </fieldset>
        <Field label="Title"><Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} /></Field>
        <Field label="Message"><Textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={1000} /></Field>
        {blocked ? <Callout tone="warn">{blocked}</Callout> : null}
        <div className="flex justify-end gap-2">
          <Btn variant="secondary" onClick={onClose}>Cancel</Btn>
          <Btn onClick={send} disabled={!!blocked}>Publish</Btn>
        </div>
      </div>
    </Modal>
  );
}

export function AnnouncementsView({ role }: { role: Role }) {
  const { d, me } = useCtx();
  const [open, setOpen] = useState(false);
  const list = d.announcements.filter((a) => a.authorId === me.id || audienceMatches(d, a, me));
  return (
    <>
      <PageHeader title="Announcements" subtitle={role === "student" ? "Notices meant for you." : "Notices you have sent or can see."}>
        {role !== "student" ? <Btn onClick={() => setOpen(true)}><Plus aria-hidden className="size-4" />New announcement</Btn> : null}
      </PageHeader>
      {list.length === 0 ? (
        <Card><Empty icon={Megaphone} title="No announcements">Nothing has been published for you yet.</Empty></Card>
      ) : (
        <ul className="space-y-3">
          {list.map((a) => (
            <li key={a.id}>
              <Card className="space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h2 className="text-[15px] font-semibold">{a.title}</h2>
                  <p className="text-[13px] text-muted">{describeAudience(d, a.audience)}</p>
                </div>
                <p>{a.body}</p>
                <p className="text-xs text-muted">{nameOf(d, a.authorId)} · {fmtDateTime(a.createdAt)}</p>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {role !== "student" ? <ComposeAnnouncement open={open} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/* ───────────── leave (student & teacher) ───────────── */
export function LeaveForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { d, me } = useCtx();
  const [kind, setKind] = useState("Medical");
  const [from, setFrom] = useState(DEMO_TODAY);
  const [to, setTo] = useState(DEMO_TODAY);
  const [reason, setReason] = useState("");
  const sec = me.role === "student" ? currentSectionOf(d, me.id) : null;
  const cc = sec ? coordinatorOf(d, sec) : null;
  const route = me.role === "student" ? (cc ? `${nameOf(d, cc)}, your class coordinator` : "your Head of Department (no coordinator is assigned)") : "your Head of Department";
  return (
    <Modal open={open} onClose={onClose} title="Apply for leave">
      <div className="space-y-4">
        <Callout>This request goes to <strong>{route}</strong>.</Callout>
        <Field label="Type"><Select value={kind} onChange={(e) => setKind(e.target.value)}>{["Medical", "Family", "Personal", "Academic / duty"].map((k) => <option key={k}>{k}</option>)}</Select></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="From"><Input type="date" value={from} min={DEMO_TODAY} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} /></Field>
          <Field label="To"><Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
        <Field label="Reason"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={400} /></Field>
        <div className="flex justify-end gap-2">
          <Btn variant="secondary" onClick={onClose}>Cancel</Btn>
          <Btn onClick={() => { if (done(leaves.apply({ kind, from, to, reason }))) { setReason(""); onClose(); } }}>Send request</Btn>
        </div>
      </div>
    </Modal>
  );
}
export function MyLeaves() {
  const { d, me } = useCtx();
  const mine = d.leaves.filter((l) => l.applicantId === me.id);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Card>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-semibold">My leave requests</h2>
          <Btn size="sm" onClick={() => setOpen(true)}><Plus aria-hidden className="size-4" />Apply</Btn>
        </div>
        {mine.length === 0 ? (
          <Empty icon={Plane} title="No leave requests">Apply for leave and track the decision here.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {mine.map((l) => (
              <li key={l.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-semibold">{l.kind} · {fmtDate(l.from)}{l.to !== l.from ? ` – ${fmtDate(l.to)}` : ""}</p>
                  <p className="text-muted">{l.reason}</p>
                  <p className="mt-0.5 text-xs text-muted">{l.status === "PENDING" ? `Waiting for ${nameOf(d, l.routedTo)} (${l.routedRole === "HOD" ? "HOD" : "class coordinator"})` : `${titleCase(l.status)} by ${nameOf(d, l.decidedBy)}${l.note ? ` · ${l.note}` : ""}`}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={LEAVE_TONE[l.status]}>{titleCase(l.status)}</Badge>
                  {l.status === "PENDING" ? <Btn size="sm" variant="secondary" onClick={() => done(leaves.cancel(l.id))}>Withdraw</Btn> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <LeaveForm open={open} onClose={() => setOpen(false)} />
    </>
  );
}
export const LeaveView = () => (
  <>
    <PageHeader title="Leave" subtitle="Requests are routed automatically to the right approver." />
    <MyLeaves />
  </>
);

/* ───────────── devices (students) ───────────── */
function guessLabel() {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone" : /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "Mac" : "Device";
  const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "browser";
  return `${os} · ${br}`;
}
export function DevicesCard() {
  const { d, me } = useCtx();
  const mine = d.devices.filter((x) => x.studentId === me.id);
  const [keyHere, setKeyHere] = useState<boolean | null>(null);
  const [label, setLabel] = useState(guessLabel);
  const [busy, setBusy] = useState(false);
  const supported = typeof window !== "undefined" && deviceKeySupported();
  useEffect(() => {
    hasDeviceKey(me.id).then(setKeyHere, () => setKeyHere(false));
  }, [me.id, mine.length]);
  const linked = mine.find((x) => x.thisBrowser && x.publicJwk) && keyHere;
  async function register() {
    setBusy(true);
    try {
      const jwk = await createDeviceKey(me.id);
      const r = devices.register(label.trim() || guessLabel(), jwk);
      if (!done(r)) await removeDeviceKey(me.id);
      else setKeyHere(true);
    } catch {
      toast("This browser cannot create a secure device key.", "err");
    }
    setBusy(false);
  }
  async function remove(id: string, here: boolean) {
    if (done(devices.remove(id)) && here) {
      await removeDeviceKey(me.id);
      setKeyHere(false);
    }
  }
  return (
    <Card>
      <CardHeader title={`Registered devices (${mine.length}/${d.settings.maxDevices})`} />
      <p className="mb-3 text-muted">QR attendance only works from a device you registered. Its private key stays inside this browser and cannot be copied out.</p>
      {mine.length === 0 ? <Empty icon={Smartphone} title="No devices yet">Register this device to check in with a QR code.</Empty> : (
        <ul className="mb-4 divide-y divide-line rounded-xl border border-line">
          {mine.map((x) => (
            <li key={x.id} className="flex items-center gap-3 px-3 py-2.5">
              {/Windows|Mac|Laptop/.test(x.label) ? <Laptop aria-hidden className="size-5 text-muted" /> : <Smartphone aria-hidden className="size-5 text-muted" />}
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{x.label} {x.thisBrowser && x.publicJwk ? <Badge tone="green">This browser</Badge> : null}</p>
                <p className="text-xs text-muted">Registered {fmtDate(x.registeredAt.slice(0, 10))}{x.publicJwk ? "" : " · set up before; register again to use it here"}</p>
              </div>
              <Btn size="sm" variant="ghost" aria-label={`Remove ${x.label}`} onClick={() => remove(x.id, !!x.thisBrowser)}><Trash2 aria-hidden className="size-4" /></Btn>
            </li>
          ))}
        </ul>
      )}
      {!supported ? <Callout tone="warn">This browser does not support secure device keys. Use a current Chrome, Edge, Safari or Firefox.</Callout> : linked ? <Callout tone="good">This browser is registered and ready for QR check-in.</Callout> : (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Name this device" className="min-w-52 flex-1"><Input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} /></Field>
          <Btn onClick={register} disabled={busy || keyHere === null}><KeyRound aria-hidden className="size-4" />{busy ? "Registering…" : "Register this device"}</Btn>
        </div>
      )}
    </Card>
  );
}

/* ───────────── profile & security ───────────── */
export function ProfileView({ role }: { role: Role }) {
  const { d, me } = useCtx();
  const sessions = d.authSessions.filter((s) => s.userId === me.id);
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const mismatch = again.length > 0 && next !== again;
  const sec = me.role === "student" ? currentSectionOf(d, me.id) : null;
  const rows = useMemo(
    () =>
      [
        ["Email", me.email],
        me.roll ? ["Roll number", me.roll] : null,
        sec ? ["Section", sectionLabel(d, sec)] : null,
        me.deptId ? ["Department", byId(d.departments, me.deptId)?.name ?? "—"] : null,
        me.programId ? ["Program", byId(d.programs, me.programId)?.name ?? "—"] : null,
      ].filter(Boolean) as [string, string][],
    [d, me, sec],
  );
  return (
    <>
      <PageHeader title="Profile & security" subtitle={me.name} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Your details" />
          <dl className="divide-y divide-line">
            {rows.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 py-2.5"><dt className="text-muted">{k}</dt><dd className="min-w-0 break-words text-right font-medium">{v}</dd></div>
            ))}
          </dl>
        </Card>
        <Card>
          <CardHeader title="Change password" />
          <form className="space-y-3" onSubmit={async (e) => {
            e.preventDefault();
            if (next === cur) return toast("Choose a password you have not used before.", "err");
            setBusy(true);
            // The attendance server is updated first, so "Password changed" only shows once both agree.
            if (me.role === "student" || me.role === "teacher") {
              const r = await liveApi("password", { role: me.role, current: cur, next });
              if (!r.ok) { setBusy(false); return toast(r.error, "err"); }
            }
            if (done(auth.changePassword(cur, next))) { setCur(""); setNext(""); setAgain(""); }
            setBusy(false);
          }}>
            <Field label="Current password"><Input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
            <Field label="New password" hint="At least 10 characters."><Input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
            <Field label="Repeat new password" error={mismatch ? "The passwords do not match." : undefined}><Input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></Field>
            <Btn type="submit" disabled={busy || !cur || next.length < 10 || next !== again}>{busy ? "Changing…" : "Change password"}</Btn>
            <p className="text-xs text-muted">Changing your password signs out every other session.</p>
          </form>
        </Card>
        <Card className={role === "student" ? "" : "lg:col-span-2"}>
          <CardHeader title="Active sessions" />
          <ul className="divide-y divide-line">
            {sessions.map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-2.5">
                <MonitorSmartphone aria-hidden className="size-5 text-muted" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{s.device}{s.id.startsWith("cur-") ? <> <Badge tone="green">This session</Badge></> : null}</p>
                  <p className="text-xs text-muted">{s.ip} · last active {fmtDateTime(s.lastActive)}</p>
                </div>
                {!s.id.startsWith("cur-") ? <Btn size="sm" variant="secondary" onClick={() => done(auth.revokeSession(s.id))}>Sign out</Btn> : null}
              </li>
            ))}
          </ul>
        </Card>
        {role === "student" ? <DevicesCard /> : null}
      </div>
    </>
  );
}

