"use client";
/* eslint-disable @next/next/no-img-element -- the QR code is a data: URL, so next/image cannot optimise it */

import { ArrowDown, ArrowRight, ArrowUp, BookOpenCheck, CalendarCheck, CheckCircle2, ClipboardCheck, ClipboardList, Copy, EyeOff, Flag, Minus, QrCode, ShieldCheck, Trophy } from "lucide-react";
import Link from "next/link";
import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";
import { Badge, Card, CardHeader, Hero, PageHeader, StatCard, cx, gradeTone } from "@/components/ui/card";
import { MiniCalendar } from "@/components/ui/calendar";
import { Bar, Donut } from "@/components/ui/charts";
import { Btn, Callout, Empty, Field, Modal, Segmented, Select, Textarea, done, toast } from "@/components/ui/kit";
import { disputes, activeSessionFor, qr } from "@/lib/domain/actions-attendance";
import { admin, assignments } from "@/lib/domain/actions-academic";
import { hasDeviceKey, signWithDeviceKey } from "@/lib/domain/device-key";
import { DEMO_TODAY, daysBetween, fmtDate, fmtDateTime, fmtShort } from "@/lib/domain/dates";
import { academicPct, assignmentPct, byId, currentSectionOf, effectiveStatus, enrolledOn, gradeFor, leaderboard, nameOf, recordFor, sectionLabel, tally } from "@/lib/domain/rules";
import { ATT_LABEL, ATT_TONE, SessionRow, WeekTimetable, pctTone, roomOf, subjectOf } from "./parts";
import { AnnouncementsView, DevicesCard, LeaveView, NotificationsView, ProfileView, titleCase, useCtx } from "./shared";
import { audienceMatches } from "@/lib/domain/rules";
import type { ClassSession, DemoState } from "@/lib/domain/types";

/** Greeting that follows the (demo) clock rather than always saying morning. */
export const greeting = (now: string) => { const h = Number(now.slice(11, 13)); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };

function useMySubjects() {
  const { d, me } = useCtx();
  const secId = currentSectionOf(d, me.id);
  const sec = byId(d.sections, secId);
  const subjects = sec ? d.subjects.filter((s) => s.programId === sec.programId && s.semester === sec.semester) : [];
  return { d, me, sec, subjects };
}

/* ───────────── dashboard ───────────── */
/** What is on for one day, as a plain list under the calendar. */
export function DaySchedule({ d, sessions, date }: { d: DemoState; sessions: ClassSession[]; date: string }) {
  const rows = sessions.filter((s) => s.date === date && s.status !== "CANCELLED").sort((a, b) => a.start.localeCompare(b.start));
  return (
    <>
      <p className="mb-2 text-[13px] font-semibold">{date === DEMO_TODAY ? "Today" : fmtShort(date)}</p>
      {rows.length === 0 ? <p className="text-muted">No classes.</p> : (
        <ul className="space-y-3">
          {rows.map((s) => (
            <li key={s.id} className="flex gap-3">
              <div className="w-12 shrink-0 tabular-nums"><p className="font-semibold">{s.start}</p><p className="text-xs text-muted">{s.end}</p></div>
              <div className="min-w-0 flex-1 border-l border-line pl-3"><p className="truncate font-medium">{subjectOf(d, s)?.name}</p><p className="truncate text-xs text-muted">{roomOf(d, s)} · {nameOf(d, s.actualTeacherId)}</p></div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function StudentDashboard() {
  const { d, me, sec, subjects } = useMySubjects();
  const overall = tally(d, me.id);
  const mine = d.sessions.filter((s) => enrolledOn(d, me.id, s.sectionId, s.date));
  const today = mine.filter((s) => s.date === DEMO_TODAY).sort((a, b) => a.start.localeCompare(b.start));
  const marked = new Set(mine.filter((s) => s.status !== "CANCELLED").map((s) => s.date));
  const live = activeSessionFor(d, me.id);
  const pending = d.assignments.filter((a) => a.completions[me.id] && a.completions[me.id]!.state !== "VERIFIED").sort((a, b) => a.due.localeCompare(b.due));
  const rank = leaderboard(d, me.id).find((r) => r.studentId === me.id);
  const news = d.announcements.filter((a) => audienceMatches(d, a, me)).slice(0, 3);
  const activity = d.notifications.filter((n) => n.userId === me.id).slice(0, 4);
  const openDisputes = d.disputes.filter((x) => x.studentId === me.id && x.status === "OPEN").length;
  const low = subjects.map((s) => ({ s, t: tally(d, me.id, { subjectId: s.id }) })).filter((x) => x.t.pct !== null && x.t.pct < 75);
  const classesToday = today.filter((s) => s.status !== "CANCELLED").length;
  const next = mine.filter((s) => s.status !== "CANCELLED" && (s.date > DEMO_TODAY || (s.date === DEMO_TODAY && s.end >= d.now.slice(11, 16)))).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))[0];
  const teacherOf = (subjectId: string) => nameOf(d, mine.filter((s) => s.subjectId === subjectId).at(-1)?.scheduledTeacherId ?? "");
  return (
    <>
      {live ? (
        <Callout tone="good" title={`${subjectOf(d, live)?.name} is open for attendance`}>
          Show your QR code to {nameOf(d, live.actualTeacherId)}. <Link href="/student/qr" className="font-semibold underline">Open QR check-in</Link>
        </Callout>
      ) : null}
      {low.length ? <Callout tone="warn" title="Attendance is below 75%">{low.map((x) => `${x.s.name} (${x.t.pct}%)`).join(", ")}</Callout> : null}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] xl:items-end">
        <Hero eyebrow={`${sec ? sectionLabel(d, sec.id) : "Not enrolled"} · ${fmtShort(DEMO_TODAY)}`} title={`Hi, ${me.name.split(" ")[0]}!`} question="What is on for today?">
          <p>{classesToday === 0 ? "No classes today." : `${classesToday} ${classesToday === 1 ? "class" : "classes"} today`}{pending.length ? `, ${pending.length} ${pending.length === 1 ? "assignment" : "assignments"} waiting.` : ", nothing pending."}</p>
          <Link href="/student/qr" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-5 text-[14px] font-semibold text-on-primary transition-[background-color,transform] hover:bg-primary-strong active:scale-[0.97]">Open QR check-in <ArrowRight aria-hidden className="size-4" /></Link>
        </Hero>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <StatCard i={1} icon={ClipboardCheck} label="Attendance" value={overall.pct === null ? "—" : `${overall.pct}%`} note={`${overall.present} of ${overall.total} classes`} tone={overall.pct !== null && overall.pct < 75 ? "amber" : "blue"} href="/student/attendance" />
          <StatCard i={2} tone="violet" icon={CalendarCheck} label="Today" value={classesToday} note={today.some((s) => s.status === "CANCELLED") ? "1 cancelled" : "On schedule"} href="/student/timetable" />
          <StatCard i={3} icon={ClipboardList} label="Assignments" value={pending.length} note={pending[0] ? `Next due ${fmtShort(pending[0].due)}` : "All verified"} tone={pending.length ? "amber" : "blue"} href="/student/assignments" />
          <StatCard i={4} tone="green" icon={Trophy} label="Playground" value={rank?.rank ? `#${rank.rank}` : "—"} note={rank?.rank ? `Score ${rank.score}` : rank?.notRankedReason ?? "Not ranked yet"} href="/student/playground" />
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <Card i={1}>
          <CardHeader title="Notifications" href="/student/notifications" />
          {activity.length === 0 ? <Empty icon={Flag} title="You are all caught up" /> : (
            <ul className="space-y-2">
              {activity.map((n) => (
                <li key={n.id}>
                  <Link href={n.href ?? "/student/notifications"} className="block rounded-2xl bg-sheet px-4 py-3 transition-colors hover:bg-raised">
                    <span className="flex items-start justify-between gap-3">
                      <span className={cx("min-w-0 truncate", n.read ? "font-medium" : "font-semibold")}>{n.title}{n.read ? null : <span className="sr-only"> (unread)</span>}</span>
                      {n.read ? null : <span aria-hidden className="mt-2 size-2 shrink-0 rounded-full bg-primary" />}
                    </span>
                    <span className="mt-0.5 line-clamp-1 block text-xs text-muted">{n.body}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card i={2}>
          <CardHeader title="Assignments" href="/student/assignments" />
          {pending.length === 0 ? <Empty icon={CheckCircle2} title="Nothing pending" /> : (
            <ul className="space-y-2">
              {pending.slice(0, 4).map((a) => (
                <li key={a.id} className="rounded-2xl bg-sheet px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 font-semibold">{a.title}</p>
                    <Badge tone={a.due < DEMO_TODAY ? "red" : daysBetween(DEMO_TODAY, a.due) <= 2 ? "amber" : "gray"}>{a.due < DEMO_TODAY ? "Overdue" : `Due ${fmtShort(a.due)}`}</Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-muted">{byId(d.subjects, a.subjectId)?.name}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card i={3} className="lg:col-span-2 xl:col-span-1">
          <MiniCalendar today={DEMO_TODAY} marked={marked} schedule={(date) => <DaySchedule d={d} sessions={mine} date={date} />} />
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card i={4}>
          <CardHeader title="Today's classes" href="/student/timetable" action="Full timetable" />
          {today.length === 0 ? <Empty icon={CalendarCheck} title="No classes today">Enjoy the day.</Empty> : <ul className="divide-y divide-line">{today.map((s) => <SessionRow key={s.id} d={d} s={s} />)}</ul>}
        </Card>
        <div className="min-w-0 space-y-6">
          {next ? (
            <section aria-label="Next class" className="rise rounded-[20px] bg-primary p-5 text-on-primary shadow-card">
              <p className="text-[13px] font-medium">Next class</p>
              <p className="mt-1 text-[20px] font-semibold leading-6">{subjectOf(d, next)?.name}</p>
              <p className="mt-1 text-[13px]">{next.date === DEMO_TODAY ? "Today" : fmtShort(next.date)}, {next.start} to {next.end} · {roomOf(d, next)}</p>
              <p className="text-[13px]">{nameOf(d, next.actualTeacherId)}</p>
              <Link href={live && live.id === next.id ? "/student/qr" : "/student/timetable"} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-full bg-surface px-4 text-[13px] font-semibold text-ink transition-transform active:scale-[0.97]">{live && live.id === next.id ? "Open QR check-in" : "See timetable"} <ArrowRight aria-hidden className="size-4" /></Link>
            </section>
          ) : null}
          <Card i={5}>
            <CardHeader title="Attendance overview" />
            {overall.pct === null ? <Empty icon={ClipboardCheck} title="No classes counted yet" /> : (
              <div className="flex flex-wrap items-center gap-6">
                <Donut size={140} centre={`${overall.pct}%`} sub="attendance" segments={[{ label: "Present", value: overall.pct, color: "var(--c-chart-a)" }, { label: "Absent", value: 100 - overall.pct || 0.01, color: "var(--c-chart-b)" }]} />
                <ul className="space-y-2 text-[13px]">
                  <li className="flex items-center gap-2"><span aria-hidden className="size-2.5 rounded-full" style={{ background: "var(--c-chart-a)" }} />Present <b className="ml-auto pl-6 tabular-nums">{overall.present}</b></li>
                  <li className="flex items-center gap-2"><span aria-hidden className="size-2.5 rounded-full" style={{ background: "var(--c-chart-b)" }} />Absent <b className="ml-auto pl-6 tabular-nums">{overall.absent}</b></li>
                  <li className="flex items-center gap-2"><span aria-hidden className="size-2.5 rounded-full border border-line" />Excused <b className="ml-auto pl-6 tabular-nums">{overall.excused}</b></li>
                </ul>
              </div>
            )}
          </Card>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card i={6}>
          <CardHeader title="Attendance by subject" href="/student/attendance" action="Details" />
          <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {subjects.map((s, k) => {
              const t = tally(d, me.id, { subjectId: s.id });
              return (
                <li key={s.id}>
                  <div className="mb-1 flex items-baseline justify-between gap-2"><span className="truncate font-medium">{s.name}</span><span className="font-semibold tabular-nums">{t.pct === null ? "—" : `${t.pct}%`}</span></div>
                  <Bar i={k} value={t.pct ?? 0} tone={pctTone(t.pct)} label={`${s.name} attendance`} />
                  <p className="mt-1 truncate text-xs text-muted">{teacherOf(s.id)} · {t.present} of {t.total} attended</p>
                </li>
              );
            })}
          </ul>
        </Card>
        <Card i={7}>
          <CardHeader title="Announcements" href="/student/announcements" />
          {news.length === 0 ? <Empty icon={Flag} title="No announcements" /> : (
            <ul className="divide-y divide-line">
              {news.map((a) => <li key={a.id} className="py-2.5"><p className="font-semibold">{a.title}</p><p className="line-clamp-2 text-muted">{a.body}</p><p className="mt-0.5 text-xs text-muted">{nameOf(d, a.authorId)} · {fmtDateTime(a.createdAt)}</p></li>)}
            </ul>
          )}
        </Card>
      </div>
      {openDisputes ? <Callout tone="info">You have {openDisputes} open attendance {openDisputes === 1 ? "dispute" : "disputes"}. <Link href="/student/disputes" className="font-semibold underline">Track them</Link></Callout> : null}
    </>
  );
}

/* ───────────── timetable ───────────── */
export function StudentTimetable() {
  const { d, me } = useCtx();
  return (
    <>
      <PageHeader title="Timetable" subtitle="Cancelled classes and proxy teachers show up here as they happen." />
      <WeekTimetable d={d} who="teacher" pick={(s) => enrolledOn(d, me.id, s.sectionId, s.date)} />
    </>
  );
}

/* ───────────── attendance & disputes ───────────── */
function DisputeModal({ sessionId, onClose }: { sessionId: string | null; onClose: () => void }) {
  const { d, me } = useCtx();
  const [reason, setReason] = useState("");
  const s = byId(d.sessions, sessionId);
  const rec = s ? recordFor(d, s.id, me.id) : undefined;
  return (
    <Modal open={!!s} onClose={onClose} title="Dispute this record">
      {s ? (
        <div className="space-y-4">
          <p>{subjectOf(d, s)?.name} · {fmtShort(s.date)} · {s.start}. Recorded as <strong>{rec ? ATT_LABEL[rec.status] : "—"}</strong>. It goes to {nameOf(d, s.actualTeacherId)} first, then your class coordinator if needed.</p>
          <Field label="What happened?" hint="At least 10 characters."><Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></Field>
          <div className="flex justify-end gap-2"><Btn variant="secondary" onClick={onClose}>Cancel</Btn><Btn onClick={() => { if (done(disputes.raise(s.id, reason))) { setReason(""); onClose(); } }}>Send dispute</Btn></div>
        </div>
      ) : null}
    </Modal>
  );
}
export function StudentAttendance() {
  const { d, me, subjects } = useMySubjects();
  const [subject, setSubject] = useState("all");
  const [only, setOnly] = useState<"all" | "absent">("all");
  const [limit, setLimit] = useState(15);
  const [dispute, setDispute] = useState<string | null>(null);
  const overall = tally(d, me.id);
  const history = useMemo(
    () =>
      d.sessions
        .filter((s) => enrolledOn(d, me.id, s.sectionId, s.date) && ["SUBMITTED", "LOCKED", "MISSED", "CANCELLED"].includes(effectiveStatus(d, s)) && (subject === "all" || s.subjectId === subject))
        .filter((s) => only === "all" || recordFor(d, s.id, me.id)?.status === "ABSENT")
        .sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start)),
    [d, me.id, subject, only],
  );
  return (
    <>
      <PageHeader title="Attendance" subtitle="Excused classes are left out of the percentage." />
      <div className="grid gap-6 lg:grid-cols-[auto_1fr]">
        <Card className="grid place-items-center">
          {overall.pct === null ? <Empty icon={ClipboardCheck} title="No classes counted yet" /> : <Donut centre={`${overall.pct}%`} sub="attendance" segments={[{ label: "Present", value: overall.pct, color: "var(--c-chart-a)" }, { label: "Absent", value: 100 - overall.pct || 0.01, color: "var(--c-chart-b)" }]} />}
          <p className="mt-2 text-center text-muted">{overall.present} present · {overall.absent} absent · {overall.excused} excused</p>
        </Card>
        <Card>
          <CardHeader title="By subject" />
          <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {subjects.map((s) => {
              const t = tally(d, me.id, { subjectId: s.id });
              const need = t.pct !== null && t.pct < 75 ? Math.ceil((0.75 * t.total - t.present) / 0.25) : 0;
              return (
                <li key={s.id}>
                  <div className="mb-1 flex justify-between gap-2"><span className="truncate font-medium">{s.name}</span><span className="font-semibold tabular-nums">{t.pct === null ? "—" : `${t.pct}%`}</span></div>
                  <Bar value={t.pct ?? 0} tone={pctTone(t.pct)} label={`${s.name} attendance`} />
                  <p className="mt-1 text-xs text-muted">{t.present}/{t.total} classes{need > 0 ? ` · attend the next ${need} to reach 75%` : ""}</p>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[15px] font-semibold">History</h2>
          <div className="flex flex-wrap items-center gap-2">
            <Select aria-label="Filter by subject" value={subject} onChange={(e) => { setSubject(e.target.value); setLimit(15); }} className="!w-auto">
              <option value="all">All subjects</option>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
            <Segmented label="Show" value={only} onChange={(v) => { setOnly(v); setLimit(15); }} options={[{ value: "all", label: "All" }, { value: "absent", label: "Absent only" }]} />
          </div>
        </div>
        {history.length === 0 ? <Empty icon={ClipboardCheck} title="Nothing to show">No classes match this filter.</Empty> : (
          <ul className="divide-y divide-line">
            {history.slice(0, limit).map((s) => {
              const rec = recordFor(d, s.id, me.id);
              const st = effectiveStatus(d, s);
              const dp = d.disputes.filter((x) => x.sessionId === s.id && x.studentId === me.id).at(-1);
              return (
                <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <div className="w-28 shrink-0"><p className="font-semibold">{fmtShort(s.date)}</p><p className="text-xs text-muted">{s.start}–{s.end}</p></div>
                  <div className="min-w-0 flex-1"><p className="truncate font-medium">{subjectOf(d, s)?.name}</p><p className="text-xs text-muted">{roomOf(d, s)} · {nameOf(d, s.actualTeacherId)}{rec?.source === "CORRECTION" ? " · corrected" : rec?.source === "QR" ? " · QR check-in" : ""}</p></div>
                  <div className="flex items-center gap-2">
                    {st === "CANCELLED" ? <Badge tone="amber">Cancelled</Badge> : st === "MISSED" ? <Badge tone="gray">Class missed</Badge> : rec ? <Badge tone={ATT_TONE[rec.status]}>{ATT_LABEL[rec.status]}</Badge> : null}
                    {dp?.status === "OPEN" ? <Badge tone="blue">Dispute open</Badge> : rec && rec.status !== "PRESENT" && !(dp && dp.status === "ACCEPTED") ? <Btn size="sm" variant="secondary" onClick={() => setDispute(s.id)}>Dispute</Btn> : null}
                    {dp && dp.status !== "OPEN" ? <Badge tone={dp.status === "ACCEPTED" ? "green" : "red"}>Dispute {dp.status.toLowerCase()}</Badge> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {history.length > limit ? <div className="mt-3 text-center"><Btn variant="secondary" onClick={() => setLimit((l) => l + 15)}>Show more</Btn></div> : null}
      </Card>
      <DisputeModal sessionId={dispute} onClose={() => setDispute(null)} />
    </>
  );
}

const STAGES = ["TEACHER", "CLASS_COORDINATOR"] as const;
const STAGE_LABEL = { TEACHER: "Teacher", CLASS_COORDINATOR: "Class coordinator", HOD: "HOD", STUDENT: "You" } as const;
export function StudentDisputes() {
  const { d, me } = useCtx();
  const mine = d.disputes.filter((x) => x.studentId === me.id).reverse();
  const corrections = d.corrections.filter((c) => c.studentId === me.id);
  return (
    <>
      <PageHeader title="Disputes" subtitle="Raise a dispute from your attendance history. Your teacher decides first; your class coordinator has the final say." />
      {mine.length === 0 ? <Card><Empty icon={Flag} title="No disputes">If a record looks wrong, open Attendance and press Dispute.</Empty></Card> : (
        <ul className="space-y-4">
          {mine.map((x) => {
            const s = byId(d.sessions, x.sessionId)!;
            return (
              <li key={x.id}>
                <Card className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div><h2 className="text-[15px] font-semibold">{subjectOf(d, s)?.name} · {fmtShort(s.date)}</h2><p className="text-muted">Recorded as {titleCase(x.fromStatus)} · “{x.reason}”</p></div>
                    <Badge tone={x.status === "OPEN" ? "blue" : x.status === "ACCEPTED" ? "green" : "red"}>{titleCase(x.status)}</Badge>
                  </div>
                  <ol aria-label="Review stages" className="flex flex-wrap items-center gap-2">
                    {STAGES.map((st, i) => {
                      const reached = STAGES.indexOf(x.stage) >= i;
                      return <li key={st} className={cx("rounded-full px-3 py-1 text-xs font-semibold", reached ? "bg-primary text-on-primary" : "bg-canvas text-muted")} aria-current={x.stage === st && x.status === "OPEN" ? "step" : undefined}>{i + 1}. {STAGE_LABEL[st]}</li>;
                    })}
                  </ol>
                  <ul className="space-y-2 border-l-2 border-line pl-4">
                    {x.history.map((h, i) => <li key={i}><p className="text-[13px]"><strong>{h.action === "RAISED" ? "You raised it" : `${nameOf(d, h.actorId)} (${STAGE_LABEL[h.stage]}) ${h.action.toLowerCase()}`}</strong> · <span className="text-muted">{fmtDateTime(h.at)}</span></p><p className="text-muted">{h.note}</p></li>)}
                  </ul>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      {corrections.length ? (
        <Card>
          <CardHeader title="Corrections affecting you" />
          <ul className="divide-y divide-line">
            {corrections.map((c) => <li key={c.id} className="flex flex-wrap justify-between gap-2 py-2.5"><span>{subjectOf(d, byId(d.sessions, c.sessionId)!)?.name} · to {titleCase(c.toStatus)}</span><Badge tone={c.status === "PENDING" ? "amber" : c.status === "APPROVED" ? "green" : "red"}>{titleCase(c.status)}</Badge></li>)}
          </ul>
        </Card>
      ) : null}
    </>
  );
}

/* ───────────── QR check-in ───────────── */
export function StudentQr() {
  const { d, me } = useCtx();
  const live = activeSessionFor(d, me.id);
  const dev = d.devices.find((x) => x.studentId === me.id && x.thisBrowser && x.publicJwk);
  const present = !!live && recordFor(d, live.id, me.id)?.status === "PRESENT";
  const [keyHere, setKeyHere] = useState<boolean | null>(null);
  const [shown, setShown] = useState(false);
  const [img, setImg] = useState("");
  const [code, setCode] = useState("");
  const [left, setLeft] = useState(30);
  useEffect(() => {
    hasDeviceKey(me.id).then(setKeyHere, () => setKeyHere(false));
  }, [me.id, d.devices.length]);
  const ready = !!dev && keyHere === true && !!live && !present;
  const running = shown && ready;
  const devId = dev?.id;
  useEffect(() => {
    if (!running || !devId) return;
    let cancelled = false;
    let expires = 0;
    async function cycle() {
      const r = qr.issue(devId!);
      if (!r.ok) {
        toast(r.message, "err");
        setShown(false);
        return;
      }
      const ch = r.data;
      const sig = await signWithDeviceKey(me.id, `${ch.id}.${ch.nonce}`);
      qr.attachSignature(ch.id, sig);
      const payload = `${ch.id}.${sig}`;
      const url = await QRCode.toDataURL(payload, { margin: 1, width: 260, color: { dark: "#0e1a3b", light: "#ffffff" } });
      if (cancelled) return;
      expires = ch.expiresAt;
      setCode(payload);
      setImg(url);
    }
    cycle();
    const iv = setInterval(() => {
      const s = Math.ceil((expires - Date.now()) / 1000);
      setLeft(Math.max(0, Math.min(30, s)));
      if (expires && s <= 0) cycle();
    }, 500);
    return () => {
      cancelled = true;
      clearInterval(iv);
    };
  }, [running, devId, me.id]);

  return (
    <>
      <PageHeader title="QR check-in" subtitle="Show a fresh, signed QR code to your teacher. They confirm you in person." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-4">
          {!live ? (
            <Empty icon={QrCode} title="No class is open right now">Your teacher opens attendance up to 15 minutes before a class starts. Use the Demo clock in the top bar to move time forward.</Empty>
          ) : present ? (
            <Callout tone="good" title="You are marked present">{subjectOf(d, live)?.name} · {live.start}. Nothing more to do.</Callout>
          ) : (
            <>
              <div><p className="text-[13px] text-muted">Open for attendance</p><h2 className="text-lg font-semibold">{subjectOf(d, live)?.name}</h2><p className="text-muted">{live.start}–{live.end} · {roomOf(d, live)} · {nameOf(d, live.actualTeacherId)}</p></div>
              {!dev || keyHere === false ? <Callout tone="warn" title="Register this device first">Add this browser as one of your devices on the right, then come back.</Callout> : null}
              {running ? (
                <div className="grid place-items-center gap-3">
                  <div className="rounded-2xl border border-line bg-white p-3">
                    {img ? <img src={img} alt="Your attendance QR code. Show it to your teacher." width={260} height={260} className="size-64 max-w-full" /> : <div className="size-64 animate-pulse rounded-xl bg-line/70" />}
                  </div>
                  <div className="w-full max-w-64"><div className="mb-1 flex justify-between text-xs text-muted"><span>Refreshes automatically</span><span className="tabular-nums" aria-live="off">{left}s</span></div><Bar value={(left / 30) * 100} tone={left < 8 ? "amber" : "blue"} label="Time until the code refreshes" /></div>
                  <Btn variant="secondary" size="sm" onClick={() => { navigator.clipboard?.writeText(code).then(() => toast("Code copied. Paste it into the teacher's scan box.")).catch(() => toast("Could not copy the code.", "err")); }}><Copy aria-hidden className="size-4" />Copy code text</Btn>
                  <Btn variant="ghost" size="sm" onClick={() => setShown(false)}><EyeOff aria-hidden className="size-4" />Hide code</Btn>
                </div>
              ) : (
                <Btn onClick={() => setShown(true)} disabled={!ready} className="w-full"><QrCode aria-hidden className="size-4" />Show my QR code</Btn>
              )}
            </>
          )}
          <p className="flex items-start gap-2 text-xs text-muted"><ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0" />Each code lasts 30 seconds, works once, and is signed by a key that never leaves this browser. A screenshot is useless, and the teacher still has to confirm you are in the room.</p>
        </Card>
        <DevicesCard />
      </div>
    </>
  );
}

/* ───────────── marks ───────────── */
export function StudentMarks() {
  const { d, me, subjects } = useMySubjects();
  const overall = academicPct(d, me.id);
  const mine = d.assessments.filter((a) => a.published && a.scores[me.id] != null);
  return (
    <>
      <PageHeader title="Marks" subtitle="Only published results appear here." />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard icon={BookOpenCheck} label="Overall" value={overall === null ? "—" : `${overall}%`} note={overall === null ? "No marks yet" : `Grade ${gradeFor(overall)}`} tone={overall !== null && overall < 50 ? "red" : "green"} />
        <StatCard icon={ClipboardList} label="Assessments" value={mine.length} note="Published" tone="blue" />
        <StatCard icon={Trophy} label="Subjects" value={subjects.length} note="This semester" tone="violet" />
      </div>
      {subjects.map((s) => {
        const list = mine.filter((a) => a.subjectId === s.id);
        return (
          <Card key={s.id}>
            <CardHeader title={s.name} />
            {list.length === 0 ? <p className="text-muted">No published marks for this subject yet.</p> : (
              <ul className="divide-y divide-line">
                {list.map((a) => {
                  const v = a.scores[me.id]!;
                  const pct = Math.round((v / a.max) * 100);
                  return <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5"><span className="font-medium">{a.title}</span><span className="flex items-center gap-3"><span className="tabular-nums">{v} / {a.max}</span><Badge tone={gradeTone(gradeFor(pct))}>{gradeFor(pct)} · {pct}%</Badge></span></li>;
                })}
              </ul>
            )}
          </Card>
        );
      })}
    </>
  );
}

/* ───────────── assignments ───────────── */
export function StudentAssignments() {
  const { d, me } = useCtx();
  const [filter, setFilter] = useState<"open" | "done" | "all">("open");
  const [openId, setOpenId] = useState<string | null>(null);
  const all = d.assignments.filter((a) => a.completions[me.id]).sort((a, b) => a.due.localeCompare(b.due));
  const list = all.filter((a) => (filter === "all" ? true : filter === "done" ? a.completions[me.id]!.state === "VERIFIED" : a.completions[me.id]!.state !== "VERIFIED"));
  const pct = assignmentPct(d, me.id);
  return (
    <>
      <PageHeader title="Assignments" subtitle="You hand work in physically. Your teacher verifies it here.">
        <Segmented label="Filter" value={filter} onChange={setFilter} options={[{ value: "open", label: "Pending" }, { value: "done", label: "Verified" }, { value: "all", label: "All" }]} />
      </PageHeader>
      <Card>
        <p className="mb-2 flex justify-between font-medium"><span>Completion</span><span className="tabular-nums">{pct ?? 0}% verified</span></p>
        <Bar value={pct ?? 0} tone="green" label="Assignments verified" />
      </Card>
      {list.length === 0 ? <Card><Empty icon={ClipboardList} title="Nothing here">No assignments match this filter.</Empty></Card> : (
        <ul className="space-y-3">
          {list.map((a) => {
            const c = a.completions[me.id]!;
            const expanded = openId === a.id;
            return (
              <li key={a.id}>
                <Card className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0"><h2 className="text-[15px] font-semibold">{a.title}</h2><p className="text-muted">{byId(d.subjects, a.subjectId)?.name} · {nameOf(d, a.createdBy)} · due {fmtDate(a.due)}</p></div>
                    <div className="flex items-center gap-2">
                      {c.state === "VERIFIED" ? <Badge tone="green">Verified</Badge> : a.due < DEMO_TODAY ? <Badge tone="red">Overdue</Badge> : c.state === "VIEWED" ? <Badge tone="blue">Viewed</Badge> : <Badge tone="amber">New</Badge>}
                      <Btn size="sm" variant="secondary" aria-expanded={expanded} onClick={() => { setOpenId(expanded ? null : a.id); if (!expanded) assignments.view(a.id); }}>{expanded ? "Hide" : "Open"}</Btn>
                    </div>
                  </div>
                  {expanded ? <div className="rounded-xl bg-canvas p-3"><p>{a.details || "No extra details."}</p>{c.state === "VERIFIED" ? <p className="mt-2 text-xs text-muted">Verified by {nameOf(d, c.verifiedBy)} on {fmtDateTime(c.verifiedAt ?? "")}</p> : <p className="mt-2 text-xs text-muted">Hand it in to your teacher. They will mark it verified here.</p>}</div> : null}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

/* ───────────── playground ───────────── */
export function StudentPlayground() {
  const { d, me } = useCtx();
  const rows = leaderboard(d, me.id);
  const mine = rows.find((r) => r.studentId === me.id);
  const w = d.settings.weights;
  const ranked = rows.filter((r) => r.rank);
  const waiting = rows.filter((r) => !r.rank);
  const Move = ({ m }: { m: number | null }) => (m === null || m === 0 ? <span className="inline-flex items-center gap-1 text-muted"><Minus aria-hidden className="size-3.5" /><span className="sr-only">No change</span></span> : m > 0 ? <span className="inline-flex items-center gap-0.5 font-semibold text-good"><ArrowUp aria-hidden className="size-3.5" />{m}<span className="sr-only"> places up</span></span> : <span className="inline-flex items-center gap-0.5 font-semibold text-bad"><ArrowDown aria-hidden className="size-3.5" />{-m}<span className="sr-only"> places down</span></span>);
  return (
    <>
      <PageHeader title="Playground" subtitle="A fair look at how your semester group is doing.">
        <Btn variant="secondary" onClick={() => done(admin.setOptOut(!me.optOutLeaderboard))}>{me.optOutLeaderboard ? "Show me on the leaderboard" : "Hide me from the leaderboard"}</Btn>
      </PageHeader>
      <Callout tone="info" title="How the score works">{w.attendance}% attendance + {w.academics}% marks + {w.assignments}% assignments. You are ranked once you have {d.settings.minSessions} counted classes, one published assessment and {d.settings.minEnrolledDays} days in your section. Ties are broken by name.</Callout>
      {me.optOutLeaderboard ? <Callout tone="warn">You are hidden from the leaderboard, so you are not ranked.</Callout> : mine ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard icon={Trophy} label="Your rank" value={mine.rank ? `#${mine.rank}` : "—"} note={mine.rank ? `of ${ranked.length} ranked` : mine.notRankedReason} tone="blue" />
          <StatCard icon={ClipboardCheck} label="Attendance" value={mine.parts.attendance === null ? "—" : `${mine.parts.attendance}%`} tone="green" />
          <StatCard icon={BookOpenCheck} label="Marks · Assignments" value={`${mine.parts.academics ?? "—"} · ${mine.parts.assignments ?? "—"}`} tone="violet" />
        </div>
      ) : null}
      <Card>
        <CardHeader title="Leaderboard" />
        {ranked.length === 0 ? <Empty icon={Trophy} title="Nobody is ranked yet">Rankings appear once students meet the eligibility rules.</Empty> : (
          <div role="region" aria-label="Leaderboard" tabIndex={0} className="relative overflow-x-auto">
            <table className="w-full min-w-[30rem] text-left text-[13.5px]">
              <thead><tr className="border-b border-line text-xs uppercase tracking-wide text-muted"><th scope="col" className="px-3 py-2.5">Rank</th><th scope="col" className="px-3 py-2.5">Student</th><th scope="col" className="px-3 py-2.5">Score</th><th scope="col" className="px-3 py-2.5">Move</th></tr></thead>
              <tbody className="divide-y divide-line">
                {ranked.map((r) => (
                  <tr key={r.studentId} className={cx(r.studentId === me.id && "bg-primary-soft")}>
                    <td className="px-3 py-2.5 font-semibold tabular-nums">#{r.rank}</td>
                    <td className="px-3 py-2.5">{r.name}{r.studentId === me.id ? <> <Badge>You</Badge></> : null}<span className="block text-xs text-muted">{r.roll}</span></td>
                    <td className="px-3 py-2.5 font-semibold tabular-nums">{r.score}</td>
                    <td className="px-3 py-2.5"><Move m={r.movement} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {waiting.length ? (
        <Card>
          <CardHeader title="Not ranked yet" />
          <ul className="divide-y divide-line">{waiting.map((r) => <li key={r.studentId} className="flex flex-wrap justify-between gap-2 py-2.5"><span>{r.name}{r.studentId === me.id ? " (you)" : ""}</span><span className="text-muted">{r.notRankedReason}</span></li>)}</ul>
        </Card>
      ) : null}
    </>
  );
}

export function StudentViews({ slug }: { slug: string }) {
  switch (slug) {
    case "": return <StudentDashboard />;
    case "timetable": return <StudentTimetable />;
    case "attendance": return <StudentAttendance />;
    case "qr": return <StudentQr />;
    case "marks": return <StudentMarks />;
    case "assignments": return <StudentAssignments />;
    case "leave": return <LeaveView />;
    case "disputes": return <StudentDisputes />;
    case "playground": return <StudentPlayground />;
    case "announcements": return <AnnouncementsView role="student" />;
    case "notifications": return <NotificationsView role="student" />;
    default: return <ProfileView role="student" />;
  }
}
