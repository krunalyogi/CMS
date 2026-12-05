"use client";

import { AlertTriangle, ClipboardCheck, Download, FileBarChart, Flag, Plane, Plus, Search, UsersRound } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge, Card, CardHeader, PageHeader, StatCard } from "@/components/ui/card";
import { Bar } from "@/components/ui/charts";
import { Btn, Callout, DataTable, Empty, Field, Input, Modal, Select, Td, Textarea, done } from "@/components/ui/kit";
import { disputes, stageReviewer } from "@/lib/domain/actions-attendance";
import { leaves, proxies, slotsApi } from "@/lib/domain/actions-academic";
import { DEMO_TODAY, dayName, fmtDate, fmtShort } from "@/lib/domain/dates";
import { byId, currentSectionOf, effectiveStatus, nameOf, proxyEligibility, sectionLabel, sessionsNeedingProxy, slotConflicts, subjectName, tally } from "@/lib/domain/rules";
import type { DemoState, User } from "@/lib/domain/types";
import { SessionRow, WeekTimetable, downloadCsv, pctTone, subjectOf } from "./parts";
import { AnnouncementsView, LEAVE_TONE, NotificationsView, ProfileView, titleCase, useCtx } from "./shared";
import { ReviewDisputes } from "./teacher";

function useDept() {
  const { d, me } = useCtx();
  const programs = d.programs.filter((p) => p.deptId === me.deptId);
  const sections = d.sections.filter((s) => programs.some((p) => p.id === s.programId) && s.active);
  const students = d.users.filter((u) => u.role === "student" && programs.some((p) => p.id === u.programId));
  const teachers = d.users.filter((u) => (u.role === "teacher" || u.role === "hod") && u.deptId === me.deptId);
  return { d, me, programs, sections, students, teachers };
}
const avgPct = (d: DemoState, ids: string[]) => {
  const vals = ids.map((id) => tally(d, id).pct).filter((x): x is number => x !== null);
  return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
};

/* ───────────── dashboard ───────────── */
export function HodDashboard() {
  const { d, me, sections, students, teachers } = useDept();
  const avg = avgPct(d, students.map((s) => s.id));
  const low = students.filter((s) => (tally(d, s.id).pct ?? 100) < 75);
  const pendingLeave = d.leaves.filter((l) => l.routedTo === me.id && l.status === "PENDING");
  const proxyNeeded = sessionsNeedingProxy(d, me.deptId);
  const toReview = d.disputes.filter((x) => x.status === "OPEN" && stageReviewer(d, x.id) === me.id);
  const corrections = d.corrections.filter((c) => c.status === "PENDING" && byId(d.users, byId(d.sessions, c.sessionId)?.scheduledTeacherId)?.deptId === me.deptId);
  const today = d.sessions.filter((s) => s.date === DEMO_TODAY && byId(d.users, s.scheduledTeacherId)?.deptId === me.deptId).sort((a, b) => a.start.localeCompare(b.start));
  return (
    <>
      <PageHeader title={byId(d.departments, me.deptId)?.name ?? "Department"} subtitle={`${me.name} · ${fmtShort(DEMO_TODAY)}`} />
      {proxyNeeded.length ? <Callout tone="warn" title={`${proxyNeeded.length} upcoming ${proxyNeeded.length === 1 ? "class has" : "classes have"} no teacher`}>Teachers on approved leave still own these classes. <Link href="/hod/leave" className="font-semibold underline">Assign proxies</Link></Callout> : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={ClipboardCheck} label="Average attendance" value={avg === null ? "—" : `${avg}%`} note={`${students.length} students`} tone={avg === null ? "blue" : pctTone(avg) === "green" ? "green" : pctTone(avg) === "amber" ? "amber" : "red"} />
        <StatCard icon={AlertTriangle} label="Below 75%" value={low.length} note="Students at risk" tone={low.length ? "red" : "green"} />
        <StatCard icon={Plane} label="Leave to approve" value={pendingLeave.length} note={`${proxyNeeded.length} classes need cover`} tone={pendingLeave.length ? "amber" : "green"} />
        <StatCard icon={Flag} label="Disputes & corrections" value={toReview.length + corrections.length} note="Waiting for you" tone={toReview.length + corrections.length ? "amber" : "green"} />
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Department classes today" href="/hod/timetable" action="Timetable" />
          {today.length === 0 ? <Empty icon={ClipboardCheck} title="No classes today" /> : <ul className="divide-y divide-line">{today.map((s) => <SessionRow key={s.id} d={d} s={s} who="section" />)}</ul>}
        </Card>
        <Card>
          <CardHeader title="Attendance by section" href="/hod/attendance" action="Analytics" />
          <ul className="space-y-3">
            {sections.map((sec) => {
              const ids = students.filter((s) => currentSectionOf(d, s.id) === sec.id).map((s) => s.id);
              const p = avgPct(d, ids);
              return <li key={sec.id}><div className="mb-1 flex justify-between gap-2"><span className="truncate">{sectionLabel(d, sec.id)}</span><span className="font-semibold tabular-nums">{p === null ? "—" : `${p}%`}</span></div><Bar value={p ?? 0} tone={pctTone(p)} label={`${sectionLabel(d, sec.id)} attendance`} /></li>;
            })}
          </ul>
          <p className="mt-4 text-xs text-muted">{teachers.length} teachers in the department.</p>
        </Card>
      </div>
    </>
  );
}

/* ───────────── attendance analytics ───────────── */
export function HodAttendance() {
  const { d, sections, students } = useDept();
  const [sec, setSec] = useState("all");
  const [q, setQ] = useState("");
  const scope = students.filter((s) => (sec === "all" || currentSectionOf(d, s.id) === sec) && s.name.toLowerCase().includes(q.trim().toLowerCase()));
  const rows = scope.map((s) => ({ s, t: tally(d, s.id) })).sort((a, b) => (a.t.pct ?? 101) - (b.t.pct ?? 101));
  const subjects = d.subjects.filter((x) => sections.some((c) => c.programId === x.programId && c.semester === x.semester));
  const sessionsDone = d.sessions.filter((s) => sections.some((c) => c.id === s.sectionId) && (sec === "all" || s.sectionId === sec));
  const count = (st: string) => sessionsDone.filter((s) => effectiveStatus(d, s) === st).length;
  return (
    <>
      <PageHeader title="Attendance" subtitle="Where attendance is healthy and where it is not.">
        <Btn variant="secondary" onClick={() => downloadCsv("attendance.csv", [["Student", "Roll", "Section", "Present", "Absent", "Excused", "Percent"], ...rows.map(({ s, t }) => [s.name, s.roll ?? "", sectionLabel(d, currentSectionOf(d, s.id) ?? ""), t.present, t.absent, t.excused, t.pct ?? ""])])}><Download aria-hidden className="size-4" />Export CSV</Btn>
      </PageHeader>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Section" className="min-w-52"><Select value={sec} onChange={(e) => setSec(e.target.value)}><option value="all">All sections</option>{sections.map((c) => <option key={c.id} value={c.id}>{sectionLabel(d, c.id)}</option>)}</Select></Field>
        <Field label="Find a student" className="min-w-52 flex-1 max-w-sm"><div className="relative"><Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" placeholder="Name" /></div></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-4">
        <StatCard icon={ClipboardCheck} label="Submitted" value={count("SUBMITTED") + count("LOCKED")} tone="green" />
        <StatCard icon={UsersRound} label="Open now" value={count("ACTIVE")} tone="blue" />
        <StatCard icon={AlertTriangle} label="Missed" value={count("MISSED")} tone={count("MISSED") ? "red" : "green"} />
        <StatCard icon={Plane} label="Cancelled" value={count("CANCELLED")} tone="amber" />
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader title="By subject" />
          <ul className="space-y-3">
            {subjects.map((sub) => {
              const vals = scope.map((s) => tally(d, s.id, { subjectId: sub.id }).pct).filter((x): x is number => x !== null);
              const p = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
              return <li key={sub.id}><div className="mb-1 flex justify-between gap-2"><span className="truncate">{sub.name}</span><span className="font-semibold tabular-nums">{p === null ? "—" : `${p}%`}</span></div><Bar value={p ?? 0} tone={pctTone(p)} label={`${sub.name} average`} /></li>;
            })}
          </ul>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title={`Students (${rows.length})`} />
          {rows.length === 0 ? <Empty icon={Search} title="No students match" /> : (
            <DataTable label="Student attendance" head={["Student", "Section", "Present", "Absent", "Attendance"]}>
              {rows.map(({ s, t }) => (
                <tr key={s.id}>
                  <Td><span className="font-medium">{s.name}</span><span className="block text-xs text-muted">{s.roll}</span></Td>
                  <Td className="text-muted">{sectionLabel(d, currentSectionOf(d, s.id) ?? "")}</Td>
                  <Td className="tabular-nums">{t.present}</Td><Td className="tabular-nums">{t.absent}</Td>
                  <Td>{t.pct === null ? "—" : <Badge tone={pctTone(t.pct)}>{t.pct}%</Badge>}</Td>
                </tr>
              ))}
            </DataTable>
          )}
        </Card>
      </div>
    </>
  );
}

/* ───────────── leave & proxy ───────────── */
export function HodLeave() {
  const { d, me, teachers } = useDept();
  const [dec, setDec] = useState<{ id: string; to: "APPROVED" | "REJECTED" } | null>(null);
  const [note, setNote] = useState("");
  const [px, setPx] = useState<string | null>(null);
  const [pick, setPick] = useState("");
  const [why, setWhy] = useState("Approved leave cover");
  const mine = d.leaves.filter((l) => l.routedTo === me.id);
  const pending = mine.filter((l) => l.status === "PENDING");
  const decided = mine.filter((l) => l.status !== "PENDING");
  const need = sessionsNeedingProxy(d, me.deptId).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  const sess = byId(d.sessions, px);
  const given = d.proxies.filter((p) => byId(d.users, p.fromTeacherId)?.deptId === me.deptId);
  return (
    <>
      <PageHeader title="Leave & proxy" subtitle="Approve teacher leave, then give the affected classes to colleagues." />
      <Card>
        <CardHeader title={`Leave requests (${pending.length} pending)`} />
        {mine.length === 0 ? <Empty icon={Plane} title="No requests">Teacher leave routed to you appears here.</Empty> : (
          <ul className="divide-y divide-line">
            {[...pending, ...decided].map((l) => (
              <li key={l.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0"><p className="font-semibold">{nameOf(d, l.applicantId)} · {l.kind}</p><p className="text-muted">{fmtDate(l.from)}{l.to !== l.from ? ` – ${fmtDate(l.to)}` : ""} · {l.reason}</p>{l.note ? <p className="text-xs text-muted">Note: {l.note}</p> : null}</div>
                {l.status === "PENDING" ? <div className="flex gap-2"><Btn size="sm" onClick={() => { setDec({ id: l.id, to: "APPROVED" }); setNote(""); }}>Approve</Btn><Btn size="sm" variant="secondary" onClick={() => { setDec({ id: l.id, to: "REJECTED" }); setNote(""); }}>Reject</Btn></div> : <Badge tone={LEAVE_TONE[l.status]}>{titleCase(l.status)}</Badge>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card>
        <CardHeader title={`Classes that need a proxy (${need.length})`} />
        {need.length === 0 ? <Empty icon={UsersRound} title="Every class is covered">Classes of teachers on approved leave appear here until you assign someone.</Empty> : (
          <ul className="divide-y divide-line">
            {need.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div><p className="font-semibold">{subjectOf(d, s)?.name} · {fmtShort(s.date)} {s.start}</p><p className="text-muted">{sectionLabel(d, s.sectionId)} · {nameOf(d, s.scheduledTeacherId)} is on leave</p></div>
                <Btn size="sm" onClick={() => { setPx(s.id); setPick(""); }}>Assign proxy</Btn>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {given.length ? (
        <Card>
          <CardHeader title="Proxies assigned" />
          <ul className="divide-y divide-line">{given.map((p) => { const s = byId(d.sessions, p.sessionId)!; return <li key={p.id} className="flex flex-wrap justify-between gap-2 py-2.5"><span>{subjectOf(d, s)?.name} · {fmtShort(s.date)} {s.start}</span><span className="text-muted">{nameOf(d, p.fromTeacherId)} → <strong className="text-ink">{nameOf(d, p.toTeacherId)}</strong></span></li>; })}</ul>
        </Card>
      ) : null}
      <Modal open={!!dec} onClose={() => setDec(null)} title={dec?.to === "APPROVED" ? "Approve leave" : "Reject leave"}>
        <div className="space-y-4">
          <Field label="Note (optional)"><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="flex justify-end gap-2"><Btn variant="secondary" onClick={() => setDec(null)}>Cancel</Btn><Btn variant={dec?.to === "REJECTED" ? "danger" : "primary"} onClick={() => { if (dec && done(leaves.decide(dec.id, dec.to, note))) setDec(null); }}>{dec?.to === "APPROVED" ? "Approve" : "Reject"}</Btn></div>
        </div>
      </Modal>
      <Modal open={!!sess} onClose={() => setPx(null)} title="Assign a proxy teacher">
        {sess ? (
          <div className="space-y-4">
            <p>{subjectOf(d, sess)?.name} · {sectionLabel(d, sess.sectionId)} · {fmtShort(sess.date)} {sess.start}–{sess.end}</p>
            <fieldset>
              <legend className="mb-1.5 text-[13px] font-medium">Choose a teacher</legend>
              <ul className="space-y-2">
                {teachers.map((t: User) => {
                  const el = proxyEligibility(d, sess, t);
                  return (
                    <li key={t.id}>
                      <label className={`flex min-h-12 items-start gap-3 rounded-xl border px-3 py-2 ${el.ok ? "cursor-pointer border-line hover:bg-canvas" : "cursor-not-allowed border-line bg-canvas opacity-70"}`}>
                        <input type="radio" name="proxy" disabled={!el.ok} checked={pick === t.id} onChange={() => setPick(t.id)} className="mt-1 size-4 accent-[#1f55e0]" />
                        <span><span className="block font-medium">{t.name}</span><span className="block text-xs text-muted">{el.ok ? "Available" : el.reasons.join(" · ")}</span></span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
            <Field label="Reason"><Input value={why} onChange={(e) => setWhy(e.target.value)} /></Field>
            <div className="flex justify-end gap-2"><Btn variant="secondary" onClick={() => setPx(null)}>Cancel</Btn><Btn disabled={!pick} onClick={() => { if (done(proxies.assign(sess.id, pick, why))) setPx(null); }}>Assign</Btn></div>
          </div>
        ) : null}
      </Modal>
    </>
  );
}

/* ───────────── timetable management ───────────── */
export function HodTimetable() {
  const { d, sections, teachers } = useDept();
  const [sec, setSec] = useState(sections[0]?.id ?? "");
  const [open, setOpen] = useState(false);
  const section = byId(d.sections, sec);
  const subjects = d.subjects.filter((s) => section && s.programId === section.programId && s.semester === section.semester);
  const [f, setF] = useState({ subjectId: "", teacherId: "", roomId: "", day: 0, start: "09:00", end: "10:00", kind: "Lecture" as "Lecture" | "Lab" });
  const draft = { ...f, sectionId: sec, day: f.day as 0 | 1 | 2 | 3 | 4, subjectId: f.subjectId || subjects[0]?.id || "", teacherId: f.teacherId || teachers[0]?.id || "", roomId: f.roomId || d.rooms[0]?.id || "" };
  const conflicts = useMemo(() => (f.end > f.start ? slotConflicts(d, draft) : []), [d, draft.sectionId, draft.teacherId, draft.roomId, draft.day, draft.start, draft.end, f.end, f.start]); // eslint-disable-line react-hooks/exhaustive-deps
  const slots = d.slots.filter((s) => s.sectionId === sec).sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
  return (
    <>
      <PageHeader title="Timetable" subtitle="Conflicts for teachers, rooms and sections are caught before you save.">
        <Btn onClick={() => setOpen(true)} disabled={!sec}><Plus aria-hidden className="size-4" />Add class slot</Btn>
      </PageHeader>
      <Field label="Section" className="max-w-sm"><Select value={sec} onChange={(e) => setSec(e.target.value)}>{sections.map((c) => <option key={c.id} value={c.id}>{sectionLabel(d, c.id)}</option>)}</Select></Field>
      <WeekTimetable d={d} who="teacher" pick={(s) => s.sectionId === sec} />
      <Card>
        <CardHeader title="Weekly pattern" />
        <DataTable label="Weekly slots" head={["Day", "Time", "Subject", "Teacher", "Room", "Type"]}>
          {slots.map((s) => <tr key={s.id}><Td>{dayName(s.day)}</Td><Td className="tabular-nums">{s.start}–{s.end}</Td><Td className="font-medium">{subjectName(d, s.subjectId)}</Td><Td>{nameOf(d, s.teacherId)}</Td><Td>{byId(d.rooms, s.roomId)?.code}</Td><Td>{s.kind}</Td></tr>)}
        </DataTable>
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title="Add a class slot">
        <div className="space-y-4">
          <p className="text-muted">{sectionLabel(d, sec)}. Only upcoming classes are generated; past classes are never changed.</p>
          <Field label="Subject"><Select value={draft.subjectId} onChange={(e) => setF({ ...f, subjectId: e.target.value })}>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
          <Field label="Teacher"><Select value={draft.teacherId} onChange={(e) => setF({ ...f, teacherId: e.target.value })}>{teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Room"><Select value={draft.roomId} onChange={(e) => setF({ ...f, roomId: e.target.value })}>{d.rooms.map((r) => <option key={r.id} value={r.id}>{r.code}</option>)}</Select></Field>
            <Field label="Day"><Select value={f.day} onChange={(e) => setF({ ...f, day: Number(e.target.value) })}>{[0, 1, 2, 3, 4].map((i) => <option key={i} value={i}>{dayName(i)}</option>)}</Select></Field>
            <Field label="Starts"><Input type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></Field>
            <Field label="Ends"><Input type="time" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></Field>
          </div>
          <Field label="Type"><Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as "Lecture" | "Lab" })}><option>Lecture</option><option>Lab</option></Select></Field>
          {f.end <= f.start ? <Callout tone="bad">The end time must be after the start time.</Callout> : null}
          {conflicts.length ? <Callout tone="bad" title="This slot clashes">{conflicts.map((c) => <p key={c.message}>{c.message}</p>)}</Callout> : f.end > f.start ? <Callout tone="good">No clashes found.</Callout> : null}
          <div className="flex justify-end gap-2"><Btn variant="secondary" onClick={() => setOpen(false)}>Cancel</Btn><Btn disabled={conflicts.length > 0 || f.end <= f.start} onClick={() => { if (done(slotsApi.create(draft))) setOpen(false); }}>Add slot</Btn></div>
        </div>
      </Modal>
    </>
  );
}

/* ───────────── disputes & corrections ───────────── */
export function HodDisputes() {
  const { d, me } = useCtx();
  const pending = d.corrections.filter((c) => c.status === "PENDING" && byId(d.users, byId(d.sessions, c.sessionId)?.scheduledTeacherId)?.deptId === me.deptId);
  const decided = d.corrections.filter((c) => c.status !== "PENDING" && byId(d.users, byId(d.sessions, c.sessionId)?.scheduledTeacherId)?.deptId === me.deptId);
  return (
    <>
      <ReviewDisputes />
      <Card>
        <CardHeader title={`Correction requests (${pending.length} pending)`} />
        {pending.length + decided.length === 0 ? <Empty icon={Flag} title="No correction requests">Teachers and accepted disputes on locked registers appear here.</Empty> : (
          <ul className="divide-y divide-line">
            {[...pending, ...decided].map((c) => {
              const s = byId(d.sessions, c.sessionId)!;
              return (
                <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0"><p className="font-semibold">{nameOf(d, c.studentId)} → {titleCase(c.toStatus)}</p><p className="text-muted">{subjectOf(d, s)?.name} · {fmtShort(s.date)} · requested by {nameOf(d, c.requestedBy)}{c.source === "DISPUTE" ? " (from a dispute)" : ""}</p><p className="text-xs text-muted">“{c.reason}”</p></div>
                  {c.status === "PENDING" ? <div className="flex gap-2"><Btn size="sm" onClick={() => done(disputes.decideCorrection(c.id, true))}>Approve</Btn><Btn size="sm" variant="secondary" onClick={() => done(disputes.decideCorrection(c.id, false))}>Decline</Btn></div> : <Badge tone={LEAVE_TONE[c.status]}>{titleCase(c.status)}</Badge>}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}

/* ───────────── people ───────────── */
export function HodPeople() {
  const { d, students, teachers } = useDept();
  const [tab, setTab] = useState<"students" | "teachers">("students");
  const [q, setQ] = useState("");
  const list = (tab === "students" ? students : teachers).filter((u) => (u.name + u.email + (u.roll ?? "")).toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      <PageHeader title="People" subtitle="Everyone in your department. Account changes are made by the administrator.">
        <div className="inline-flex gap-1 rounded-xl bg-canvas p-1" role="group" aria-label="Show">
          {(["students", "teachers"] as const).map((t) => <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)} className={`min-h-9 rounded-lg px-3 text-[13px] font-semibold ${tab === t ? "bg-surface text-primary shadow-sm" : "text-muted"}`}>{titleCase(t)} ({(t === "students" ? students : teachers).length})</button>)}
        </div>
      </PageHeader>
      <Field label="Search" className="max-w-sm"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, email or roll number" /></Field>
      <Card>
        {list.length === 0 ? <Empty icon={Search} title="No one matches" /> : (
          <DataTable label={titleCase(tab)} head={tab === "students" ? ["Name", "Roll", "Section", "Attendance", "Status"] : ["Name", "Email", "Classes this term", "Status"]}>
            {list.map((u) => tab === "students" ? (
              <tr key={u.id}><Td className="font-medium">{u.name}</Td><Td>{u.roll}</Td><Td className="text-muted">{sectionLabel(d, currentSectionOf(d, u.id) ?? "")}</Td><Td className="tabular-nums">{tally(d, u.id).pct ?? "—"}{tally(d, u.id).pct === null ? "" : "%"}</Td><Td><Badge tone={u.status === "ACTIVE" ? "green" : "red"}>{titleCase(u.status)}</Badge></Td></tr>
            ) : (
              <tr key={u.id}><Td className="font-medium">{u.name}</Td><Td className="text-muted">{u.email}</Td><Td className="tabular-nums">{d.slots.filter((s) => s.teacherId === u.id).length} weekly</Td><Td><Badge tone={u.status === "ACTIVE" ? "green" : "red"}>{titleCase(u.status)}</Badge></Td></tr>
            ))}
          </DataTable>
        )}
      </Card>
    </>
  );
}

/* ───────────── reports ───────────── */
export function HodReports() {
  const { d, teachers } = useDept();
  const rows = teachers.map((t) => {
    const mine = d.sessions.filter((s) => s.scheduledTeacherId === t.id);
    const count = (st: string) => mine.filter((s) => effectiveStatus(d, s) === st).length;
    return { t, taken: count("SUBMITTED") + count("LOCKED"), missed: count("MISSED"), cancelled: count("CANCELLED"), proxyOut: mine.filter((s) => s.actualTeacherId !== t.id).length, proxyIn: d.sessions.filter((s) => s.actualTeacherId === t.id && s.scheduledTeacherId !== t.id).length, leave: d.leaves.filter((l) => l.applicantId === t.id && l.status === "APPROVED").length };
  });
  return (
    <>
      <PageHeader title="Reports" subtitle="Teaching workload and class delivery for the department.">
        <Btn variant="secondary" onClick={() => downloadCsv("workload.csv", [["Teacher", "Classes taken", "Missed", "Cancelled", "Handed to proxy", "Proxy taken", "Approved leaves"], ...rows.map((r) => [r.t.name, r.taken, r.missed, r.cancelled, r.proxyOut, r.proxyIn, r.leave])])}><Download aria-hidden className="size-4" />Export CSV</Btn>
      </PageHeader>
      <Card>
        <CardHeader title="Teacher workload" />
        <DataTable label="Teacher workload" head={["Teacher", "Taken", "Missed", "Cancelled", "Handed to proxy", "Proxy taken", "Leaves"]}>
          {rows.map((r) => <tr key={r.t.id}><Td className="font-medium">{r.t.name}</Td><Td className="tabular-nums">{r.taken}</Td><Td className="tabular-nums">{r.missed ? <Badge tone="red">{r.missed}</Badge> : 0}</Td><Td className="tabular-nums">{r.cancelled}</Td><Td className="tabular-nums">{r.proxyOut}</Td><Td className="tabular-nums">{r.proxyIn}</Td><Td className="tabular-nums">{r.leave}</Td></tr>)}
        </DataTable>
      </Card>
      <Callout tone="info"><FileBarChart aria-hidden className="mr-1.5 inline size-4" />Attendance exports for students are on the Attendance page.</Callout>
    </>
  );
}

export function HodViews({ slug }: { slug: string }) {
  switch (slug) {
    case "": return <HodDashboard />;
    case "attendance": return <HodAttendance />;
    case "leave": return <HodLeave />;
    case "timetable": return <HodTimetable />;
    case "disputes": return <HodDisputes />;
    case "people": return <HodPeople />;
    case "reports": return <HodReports />;
    case "announcements": return <AnnouncementsView role="hod" />;
    case "notifications": return <NotificationsView role="hod" />;
    default: return <ProfileView role="hod" />;
  }
}
