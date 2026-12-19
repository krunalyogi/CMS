"use client";
/* eslint-disable @next/next/no-img-element -- the QR code is a data: URL, so next/image cannot optimise it */

import { ArrowDown, ArrowUp, BookOpenCheck, CalendarCheck, CheckCircle2, ClipboardCheck, ClipboardList, EyeOff, Flag, Minus, QrCode, ShieldCheck, Smartphone, Trophy } from "lucide-react";
import Link from "next/link";
import QRCode from "qrcode";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Badge, Card, CardHeader, PageHeader, StatCard, StatGrid, cx, gradeTone } from "@/components/ui/card";
import { Bar, Ring } from "@/components/ui/charts";
import { Btn, Callout, Empty, Field, Input, Modal, Segmented, Select, Textarea, done, toast } from "@/components/ui/kit";
import { disputes, activeSessionFor } from "@/lib/domain/actions-attendance";
import { admin, assignments } from "@/lib/domain/actions-academic";
import { createDeviceKey, deviceKeySupported, hasDeviceKey, signWithDeviceKey } from "@/lib/domain/device-key";
import { liveApi, usePoll } from "@/lib/live/client";
import { QR_REFRESH_SECONDS, encodeQr, signedText, type StudentState } from "@/lib/live/shared";
import { DEMO_TODAY, daysBetween, fmtDate, fmtDateTime, fmtShort } from "@/lib/domain/dates";
import { academicPct, assignmentPct, byId, currentSectionOf, effectiveStatus, enrolledOn, gradeFor, leaderboard, nameOf, recordFor, sectionLabel, tally } from "@/lib/domain/rules";
import { ATT_LABEL, ATT_TONE, SessionRow, WeekTimetable, pctTone, roomOf, subjectOf } from "./parts";
import { AnnouncementsView, LeaveView, NotificationsView, ProfileView, titleCase, useCtx } from "./shared";
import { audienceMatches } from "@/lib/domain/rules";

function useMySubjects() {
  const { d, me } = useCtx();
  const secId = currentSectionOf(d, me.id);
  const sec = byId(d.sections, secId);
  const subjects = sec ? d.subjects.filter((s) => s.programId === sec.programId && s.semester === sec.semester) : [];
  return { d, me, sec, subjects };
}

/* ───────────── dashboard ───────────── */
export function StudentDashboard() {
  const { d, me, sec, subjects } = useMySubjects();
  const overall = tally(d, me.id);
  const today = d.sessions.filter((s) => s.date === DEMO_TODAY && enrolledOn(d, me.id, s.sectionId, s.date)).sort((a, b) => a.start.localeCompare(b.start));
  const live = activeSessionFor(d, me.id);
  const pending = d.assignments.filter((a) => a.completions[me.id] && a.completions[me.id]!.state !== "VERIFIED").sort((a, b) => a.due.localeCompare(b.due));
  const rank = leaderboard(d, me.id).find((r) => r.studentId === me.id);
  const news = d.announcements.filter((a) => audienceMatches(d, a, me)).slice(0, 3);
  const openDisputes = d.disputes.filter((x) => x.studentId === me.id && x.status === "OPEN").length;
  const low = subjects.map((s) => ({ s, t: tally(d, me.id, { subjectId: s.id }) })).filter((x) => x.t.pct !== null && x.t.pct < 75);
  return (
    <>
      <PageHeader title={`Hello, ${me.name.split(" ")[0]}`} subtitle={`${sec ? sectionLabel(d, sec.id) : "Not enrolled"} · ${fmtShort(DEMO_TODAY)}`} />
      {live ? (
        <Callout tone="good" title={`${subjectOf(d, live)?.name} is open for attendance`}>
          Show your QR code to {nameOf(d, live.actualTeacherId)}. <Link href="/student/qr" className="font-semibold underline">Open QR check-in</Link>
        </Callout>
      ) : null}
      {low.length ? <Callout tone="warn" title="Attendance is below 75%">{low.map((x) => `${x.s.name} (${x.t.pct}%)`).join(", ")}</Callout> : null}
      <StatGrid className="sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={ClipboardCheck} label="Attendance" value={overall.pct === null ? "—" : `${overall.pct}%`} note={`${overall.present} of ${overall.total} classes`} tone={overall.pct === null ? "blue" : pctTone(overall.pct) === "green" ? "green" : pctTone(overall.pct) === "amber" ? "amber" : "red"} />
        <StatCard icon={CalendarCheck} label="Classes today" value={today.filter((s) => s.status !== "CANCELLED").length} note={today.some((s) => s.status === "CANCELLED") ? "1 cancelled" : "On schedule"} tone="violet" />
        <StatCard icon={ClipboardList} label="Assignments pending" value={pending.length} note={pending[0] ? `Next due ${fmtShort(pending[0].due)}` : "All verified"} tone={pending.length ? "amber" : "green"} />
        <StatCard icon={Trophy} label="Playground rank" value={rank?.rank ? `#${rank.rank}` : "—"} note={rank?.rank ? `Score ${rank.score}` : rank?.notRankedReason ?? "Not ranked yet"} tone="blue" />
      </StatGrid>
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Today's classes" href="/student/timetable" action="Full timetable" />
          {today.length === 0 ? <Empty icon={CalendarCheck} title="No classes today">Enjoy the day.</Empty> : <ul className="divide-y divide-line">{today.map((s) => <SessionRow key={s.id} d={d} s={s} />)}</ul>}
        </Card>
        <Card>
          <CardHeader title="Attendance by subject" href="/student/attendance" action="Details" />
          <ul className="space-y-3">
            {subjects.map((s) => {
              const t = tally(d, me.id, { subjectId: s.id });
              return (
                <li key={s.id}>
                  <div className="mb-1 flex justify-between gap-2"><span className="truncate">{s.name}</span><span className="font-semibold tabular-nums">{t.pct === null ? "—" : `${t.pct}%`}</span></div>
                  <Bar value={t.pct ?? 0} tone={pctTone(t.pct)} label={`${s.name} attendance`} />
                </li>
              );
            })}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Upcoming assignments" href="/student/assignments" />
          {pending.length === 0 ? <Empty icon={CheckCircle2} title="Nothing pending" /> : (
            <ul className="divide-y divide-line">
              {pending.slice(0, 4).map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0"><p className="truncate font-medium">{a.title}</p><p className="text-xs text-muted">{byId(d.subjects, a.subjectId)?.name}</p></div>
                  <Badge tone={a.due < DEMO_TODAY ? "red" : daysBetween(DEMO_TODAY, a.due) <= 2 ? "amber" : "gray"}>{a.due < DEMO_TODAY ? "Overdue" : `Due ${fmtShort(a.due)}`}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title="Latest announcements" href="/student/announcements" />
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
          {overall.pct === null ? <Empty icon={ClipboardCheck} title="No classes counted yet" /> : <Ring value={overall.pct} label="Overall attendance" sub="attendance" size={176} />}
          <dl className="mt-4 grid w-full grid-cols-3 divide-x divide-line border-t border-line pt-3 text-center">
            {([["Present", overall.present], ["Absent", overall.absent], ["Excused", overall.excused]] as const).map(([k, v]) => (
              <div key={k} className="px-3">
                <dt className="text-xs text-muted">{k}</dt>
                <dd className="text-[17px] font-semibold tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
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
                      return <li key={st} className={cx("rounded-full px-3 py-1 text-xs font-semibold", reached ? "bg-primary text-white" : "bg-canvas text-muted")} aria-current={x.stage === st && x.status === "OPEN" ? "step" : undefined}>{i + 1}. {STAGE_LABEL[st]}</li>;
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
const liveKey = (userId: string) => `live:${userId}`;
const liveDeviceKey = (userId: string) => `gv-live-device:${userId}`;
function phoneName() {
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone" : /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "Mac" : "Phone";
  const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : /Firefox\//.test(ua) ? "Firefox" : "Browser";
  return `${os}, ${br}`;
}

/**
 * QR check-in runs on the attendance server, so the teacher's phone and this phone see the same class.
 * The code is signed by a key made on this phone and carries a one-time number that expires in seconds.
 */
export function StudentQr() {
  const { me } = useCtx();
  const [st, setSt] = useState<StudentState | null>(null);
  const [problem, setProblem] = useState("");
  const [keyOk, setKeyOk] = useState<boolean | null>(null);
  const [shown, setShown] = useState(false);
  const load = useCallback(async () => {
    const r = await liveApi<StudentState>("student/state");
    if (!r.ok) { setProblem(r.status === 401 ? "Your sign-in to the attendance server has expired. Sign out and sign in again." : r.error); return; }
    setProblem("");
    setSt(r.data);
    setKeyOk(!!r.data.device && localStorage.getItem(liveDeviceKey(me.id)) === r.data.device.id && (await hasDeviceKey(liveKey(me.id))));
  }, [me.id]);
  usePoll(load, 2000);
  const ses = st?.session ?? null;

  return (
    <>
      <PageHeader title="QR check-in" subtitle="Show a fresh, signed QR code to your teacher when attendance is open." />
      {problem ? <Callout tone="bad">{problem}</Callout> : null}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card className="space-y-4">
          {!st ? <div role="status" aria-label="Loading" className="h-72 animate-pulse rounded-xl bg-raised" /> : !ses ? (
            <Empty icon={QrCode} title="No class is taking attendance">Keep this page open. Your code appears here as soon as your teacher starts the class.</Empty>
          ) : st.record ? (
            <div aria-live="polite" className="py-6 text-center">
              <CheckCircle2 aria-hidden className="mx-auto size-10 text-good" />
              <h2 className="mt-3 text-[20px] font-semibold">You are marked present</h2>
              <p className="mt-1 text-muted">{ses.subject} · {ses.room} · {new Date(st.record.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false })}</p>
              <p className="text-[13px] text-muted">{st.record.method === "QR" ? `Scanned by ${ses.teacher}` : `Marked by hand: ${st.record.reason}`}</p>
            </div>
          ) : (
            <>
              <div><p className="text-[13px] text-muted">Open for attendance</p><h2 className="text-lg font-semibold">{ses.subject}</h2><p className="text-muted">{ses.room} · {ses.teacher}</p></div>
              {!keyOk ? <Callout tone="warn" title="Register this phone first">Use the Registered phone section on this page. Your code can only come from your registered phone.</Callout> : shown ? (
                <LiveCode userId={me.id} deviceId={st.device!.id} sessionId={ses.id} onHide={() => setShown(false)} />
              ) : (
                <Btn onClick={() => setShown(true)} className="w-full"><QrCode aria-hidden className="size-4" />Show my QR code</Btn>
              )}
            </>
          )}
          <p className="flex items-start gap-2 text-xs text-muted"><ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0" />A new code is made every {QR_REFRESH_SECONDS} seconds and each one works once. It is signed by a key that never leaves this phone, so a screenshot or a friend&apos;s phone cannot mark you present.</p>
        </Card>
        <ThisPhone st={st} keyOk={keyOk} onDone={load} />
      </div>
    </>
  );
}

function ThisPhone({ st, keyOk, onDone }: { st: StudentState | null; keyOk: boolean | null; onDone: () => Promise<void> }) {
  const { me } = useCtx();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  async function register() {
    setBusy(true);
    try {
      const jwk = await createDeviceKey(liveKey(me.id));
      const r = await liveApi<{ id: string }>("student/device", { name: name.trim() || phoneName(), jwk });
      if (!r.ok) throw new Error(r.error);
      localStorage.setItem(liveDeviceKey(me.id), r.data.id);
      toast("This phone is registered for QR check-in.");
      await onDone();
    } catch (e) {
      toast(e instanceof Error ? e.message : "This phone could not be registered.", "err");
    }
    setBusy(false);
  }
  return (
    <Card className="space-y-4">
      <CardHeader title="Registered phone" />
      {!st ? null : keyOk ? (
        <div className="flex items-center gap-3 rounded-xl border border-line px-4 py-3">
          <Smartphone aria-hidden className="size-5 text-primary" />
          <div className="min-w-0"><p className="font-medium">{st.device?.name}</p><p className="text-xs text-muted">This phone · registered {fmtDate(st.device!.createdAt.slice(0, 10))}</p></div>
        </div>
      ) : (
        <>
          <p className="text-muted">{st.device ? `Your registered phone is ${st.device.name}. Registering this one replaces it.` : "You have no registered phone yet."} The phone makes a private key that cannot be copied off it.</p>
          {typeof window !== "undefined" && !deviceKeySupported() ? <Callout tone="bad">This browser cannot keep a private key. Open the portal in Chrome or Safari.</Callout> : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <Field label="Phone name" className="flex-1"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder={typeof navigator === "undefined" ? "Phone" : phoneName()} maxLength={60} /></Field>
              <Btn onClick={register} disabled={busy}><Smartphone aria-hidden className="size-4" />{busy ? "Registering…" : "Register this phone"}</Btn>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

function LiveCode({ userId, deviceId, sessionId, onHide }: { userId: string; deviceId: string; sessionId: string; onHide: () => void }) {
  const [src, setSrc] = useState("");
  const [err, setErr] = useState("");
  const [madeAt, setMadeAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    async function make() {
      const r = await liveApi<{ nonce: string }>("student/challenge", { sessionId });
      if (!alive) return;
      if (!r.ok) { setErr(r.error); timer = setTimeout(make, 3000); return; }
      try {
        const body = { s: sessionId, u: userId, d: deviceId, n: r.data.nonce, t: Date.now() };
        const sig = await signWithDeviceKey(liveKey(userId), signedText(body));
        const url = await QRCode.toDataURL(encodeQr({ ...body, sig }), { margin: 1, width: 320, errorCorrectionLevel: "L", color: { dark: "#0f1b33", light: "#ffffff" } });
        if (!alive) return;
        setSrc(url);
        setErr("");
        setMadeAt(Date.now());
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Could not make the code.");
      }
      timer = setTimeout(make, QR_REFRESH_SECONDS * 1000);
    }
    make();
    return () => { alive = false; clearTimeout(timer); };
  }, [sessionId, userId, deviceId]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);
  const left = madeAt ? Math.max(0, QR_REFRESH_SECONDS - (now - madeAt) / 1000) : QR_REFRESH_SECONDS;
  return (
    <div className="grid place-items-center gap-3">
      <div className="w-full max-w-[300px] rounded-xl border border-line bg-white p-2">
        {src ? <img src={src} alt="Your attendance QR code. Show it to your teacher." className="aspect-square w-full" /> : <div className="aspect-square w-full animate-pulse rounded-lg bg-raised" />}
      </div>
      <div className="w-full max-w-[300px]">
        <div className="mb-1 flex justify-between text-xs text-muted"><span>New code in</span><span className="tabular-nums">{Math.ceil(left)}s</span></div>
        <Bar value={(left / QR_REFRESH_SECONDS) * 100} tone="blue" label="Time until the code refreshes" />
      </div>
      {err ? <p role="alert" className="text-[13px] text-bad">{err}</p> : null}
      <Btn variant="ghost" size="sm" onClick={onHide}><EyeOff aria-hidden className="size-4" />Hide code</Btn>
    </div>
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
      <StatGrid className="max-sm:grid-cols-1 sm:grid-cols-3">
        <StatCard icon={BookOpenCheck} label="Overall" value={overall === null ? "—" : `${overall}%`} note={overall === null ? "No marks yet" : `Grade ${gradeFor(overall)}`} tone={overall !== null && overall < 50 ? "red" : "green"} />
        <StatCard icon={ClipboardList} label="Assessments" value={mine.length} note="Published" tone="blue" />
        <StatCard icon={Trophy} label="Subjects" value={subjects.length} note="This semester" tone="violet" />
      </StatGrid>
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
        <StatGrid className="max-sm:grid-cols-1 sm:grid-cols-3">
          <StatCard icon={Trophy} label="Your rank" value={mine.rank ? `#${mine.rank}` : "—"} note={mine.rank ? `of ${ranked.length} ranked` : mine.notRankedReason} tone="blue" />
          <StatCard icon={ClipboardCheck} label="Attendance" value={mine.parts.attendance === null ? "—" : `${mine.parts.attendance}%`} tone="green" />
          <StatCard icon={BookOpenCheck} label="Marks · Assignments" value={`${mine.parts.academics ?? "—"} · ${mine.parts.assignments ?? "—"}`} tone="violet" />
        </StatGrid>
      ) : null}
      <Card>
        <CardHeader title="Leaderboard" />
        {ranked.length === 0 ? <Empty icon={Trophy} title="Nobody is ranked yet">Rankings appear once students meet the eligibility rules.</Empty> : (
          <div role="region" aria-label="Leaderboard" tabIndex={0} className="relative overflow-x-auto">
            <table className="w-full min-w-[30rem] text-left text-[13.5px]">
              <thead><tr className="border-b border-line text-[12.5px] font-medium text-muted"><th scope="col" className="px-3 py-2.5">Rank</th><th scope="col" className="px-3 py-2.5">Student</th><th scope="col" className="px-3 py-2.5">Score</th><th scope="col" className="px-3 py-2.5">Move</th></tr></thead>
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
