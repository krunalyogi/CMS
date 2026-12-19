"use client";

import { ArrowRight, BookOpenCheck, Camera, CheckCircle2, ClipboardList, DoorOpen, Flag, Play, Plane, QrCode, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Badge, Card, CardHeader, Hero, PageHeader, StatCard, cx } from "@/components/ui/card";
import { greeting } from "./student";
import { MiniCalendar } from "@/components/ui/calendar";
import { Bar } from "@/components/ui/charts";
import { Btn, Callout, DataTable, Empty, Field, Input, Modal, Segmented, Select, Td, Textarea, done, toast } from "@/components/ui/kit";
import { getState } from "@/lib/domain/core";
import { correctionApprover, disputes, qr, sessions, stageReviewer } from "@/lib/domain/actions-attendance";
import { assignments, leaves, marks } from "@/lib/domain/actions-academic";
import { verifyDeviceSignature } from "@/lib/domain/device-key";
import { DEMO_TODAY, addDays, fmtDate, fmtShort } from "@/lib/domain/dates";
import { byId, coordinatedSections, coordinatorOf, currentSectionOf, effectiveStatus, eligibleStudents, nameOf, recordFor, sectionLabel, subjectName, tally } from "@/lib/domain/rules";
import { MANUAL_REASONS, type AttendanceStatus, type ClassSession, type DemoState, type ManualReason } from "@/lib/domain/types";
import { ATT_LABEL, ATT_TONE, SessionRow, WeekTimetable, pctTone, roomOf, subjectOf } from "./parts";
import { AnnouncementsView, LEAVE_TONE, MyLeaves, NotificationsView, ProfileView, titleCase, useCtx } from "./shared";

/* ───────────── QR scanning (teacher side) ───────────── */
type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
declare global {
  interface Window {
    BarcodeDetector?: new (o: { formats: string[] }) => Detector;
  }
}
function CameraScan({ onCode, onClose }: { onCode: (v: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let stream: MediaStream | undefined;
    let stop = false;
    (async () => {
      try {
        const det = new window.BarcodeDetector!({ formats: ["qr_code"] });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (!video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        while (!stop) {
          const found = await det.detect(video.current).catch(() => []);
          if (found[0]) {
            onCode(found[0].rawValue);
            return;
          }
          await new Promise((r) => setTimeout(r, 300));
        }
      } catch {
        setErr("Camera access was blocked or is unavailable. Paste the code instead.");
      }
    })();
    return () => {
      stop = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onCode]);
  return (
    <div className="space-y-3">
      {err ? <Callout tone="warn">{err}</Callout> : <video ref={video} muted playsInline aria-label="Camera preview for scanning a QR code" className="aspect-square w-full max-w-sm rounded-xl bg-ink object-cover" />}
      <Btn variant="secondary" onClick={onClose}>Close camera</Btn>
    </div>
  );
}

function QrConfirm() {
  const { d } = useCtx();
  const [code, setCode] = useState("");
  const [camera, setCamera] = useState(false);
  const [pending, setPending] = useState<{ challengeId: string; studentId: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const canCamera = typeof window !== "undefined" && !!window.BarcodeDetector;

  async function check(raw: string) {
    setBusy(true);
    const [id, sig] = raw.trim().split(".");
    const cur = getState();
    const ch = cur.challenges.find((c) => c.id === id);
    const dev = ch ? cur.devices.find((x) => x.id === ch.deviceId) : undefined;
    const valid = !!(ch && dev?.publicJwk && sig && (await verifyDeviceSignature(dev.publicJwk, `${ch.id}.${ch.nonce}`, sig)));
    const r = qr.verify(raw, valid);
    if (done(r)) {
      setPending(r.data);
      setCode("");
    }
    setBusy(false);
  }
  const onCamera = (v: string) => {
    setCamera(false);
    check(v);
  };
  return (
    <div className="space-y-3 rounded-xl border border-line p-4">
      <h3 className="flex items-center gap-2 font-semibold"><QrCode aria-hidden className="size-4" />Scan a student&apos;s QR code</h3>
      {pending ? (
        <Callout tone="good" title={`Code verified for ${nameOf(d, pending.studentId)}`}>
          <p>Check that this is the student standing in front of you, then confirm. Nothing is recorded until you do.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn onClick={() => { done(qr.confirm(pending.challengeId)); setPending(null); }}><CheckCircle2 aria-hidden className="size-4" />Confirm {byId(d.users, pending.studentId)?.name.split(" ")[0]} is present</Btn>
            <Btn variant="secondary" onClick={() => setPending(null)}>Not this student</Btn>
          </div>
        </Callout>
      ) : camera ? (
        <CameraScan onCode={onCamera} onClose={() => setCamera(false)} />
      ) : (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); check(code); }}>
          <Field label="Code from the student's screen" className="min-w-52 flex-1"><Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Paste the copied code" autoComplete="off" /></Field>
          <Btn type="submit" disabled={!code.trim() || busy}>Verify code</Btn>
          {canCamera ? <Btn variant="secondary" onClick={() => setCamera(true)}><Camera aria-hidden className="size-4" />Use camera</Btn> : null}
        </form>
      )}
      <p className="text-xs text-muted">Step 1 checks the code is genuine and fresh. Step 2 is your confirmation. If someone has no phone, mark them present by hand below.</p>
    </div>
  );
}

/* ───────────── class register ───────────── */
function ClassRegister({ s, onClose }: { s: ClassSession; onClose: () => void }) {
  const { d } = useCtx();
  const roster = eligibleStudents(d, s).sort((a, b) => (a.roll ?? "").localeCompare(b.roll ?? ""));
  const st = effectiveStatus(d, s);
  const editable = st === "ACTIVE";
  const [fix, setFix] = useState<{ studentId: string; to: AttendanceStatus } | null>(null);
  const [why, setWhy] = useState("");
  const [zero, setZero] = useState(false);
  const present = roster.filter((u) => recordFor(d, s.id, u.id)?.status === "PRESENT").length;
  const marked = roster.filter((u) => recordFor(d, s.id, u.id)).length;
  const [reason, setReason] = useState<ManualReason>(MANUAL_REASONS[0]);
  const set = (id: string, v: AttendanceStatus) => {
    const r = sessions.mark(s.id, id, v, reason);
    if (!r.ok) toast(r.message, "err");
  };
  const submit = (confirmZero = false) => {
    const r = sessions.submit(s.id, { confirmZeroPresent: confirmZero });
    if (!r.ok && r.code === "CONFIRM_ZERO_PRESENT") return setZero(true);
    if (done(r)) onClose();
  };
  return (
    <div className="space-y-4">
      <p className="text-muted">{subjectOf(d, s)?.name} · {sectionLabel(d, s.sectionId)} · {fmtShort(s.date)} {s.start}–{s.end} · {roomOf(d, s)}</p>
      {editable ? <QrConfirm /> : <Callout tone={st === "LOCKED" ? "warn" : "info"}>{st === "LOCKED" ? "This register is locked. Changes need HOD approval." : "Submitted. You can request a correction for any student; the HOD approves it."}</Callout>}
      {editable ? (
        <Field label="Reason when you mark someone present by hand" hint="Applies to the Present buttons below. QR check-in needs no reason.">
          <Select value={reason} onChange={(e) => setReason(e.target.value as ManualReason)}>{MANUAL_REASONS.map((r) => <option key={r}>{r}</option>)}</Select>
        </Field>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold tabular-nums">{present} present · {roster.length - present} {editable ? "not present yet" : "absent"} · {roster.length} students</p>
        {editable ? <Btn size="sm" variant="secondary" onClick={() => roster.forEach((u) => !recordFor(d, s.id, u.id) && set(u.id, "PRESENT"))}>Mark unmarked as present</Btn> : null}
      </div>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {roster.map((u) => {
          const rec = recordFor(d, s.id, u.id);
          return (
            <li key={u.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
              <div className="min-w-0 flex-1"><p className="truncate font-medium">{u.name}</p><p className="text-xs text-muted">{u.roll}{rec?.source === "QR" ? " · QR" : rec?.source === "CORRECTION" ? " · corrected" : rec?.reason ? ` · by hand: ${rec.reason}` : ""}</p></div>
              {editable ? (
                <div role="group" aria-label={`Attendance for ${u.name}`} className="flex gap-1">
                  {(["PRESENT", "ABSENT", "EXCUSED"] as const).map((v) => (
                    <button key={v} type="button" aria-pressed={rec?.status === v} onClick={() => set(u.id, v)} className={cx("min-h-9 min-w-9 rounded-lg border px-2.5 text-[13px] font-semibold", rec?.status === v ? { PRESENT: "border-good bg-good-soft text-good", ABSENT: "border-bad bg-bad-soft text-bad", EXCUSED: "border-warn bg-warn-soft text-warn" }[v] : "border-line text-muted hover:bg-canvas")}>
                      <span aria-hidden>{v[0]}</span><span className="sr-only">{ATT_LABEL[v]}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  {rec ? <Badge tone={ATT_TONE[rec.status]}>{ATT_LABEL[rec.status]}</Badge> : <Badge tone="gray">No record</Badge>}
                  {rec ? <Btn size="sm" variant="ghost" onClick={() => setFix({ studentId: u.id, to: rec.status === "PRESENT" ? "ABSENT" : "PRESENT" })}>Request correction</Btn> : null}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {editable ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted">{roster.length - marked} unmarked students become absent when you submit.</p>
          <Btn onClick={() => submit()}>Submit attendance</Btn>
        </div>
      ) : null}
      <Modal open={zero} onClose={() => setZero(false)} title="Nobody is marked present">
        <p className="mb-4">Submitting now records every student as absent. Are you sure?</p>
        <div className="flex justify-end gap-2"><Btn variant="secondary" onClick={() => setZero(false)}>Go back</Btn><Btn variant="danger" onClick={() => { setZero(false); submit(true); }}>Submit all absent</Btn></div>
      </Modal>
      <Modal open={!!fix} onClose={() => setFix(null)} title="Request a correction">
        {fix ? (
          <div className="space-y-4">
            <p>Change {nameOf(d, fix.studentId)} to <strong>{ATT_LABEL[fix.to]}</strong>. The HOD reviews it and the change is logged.</p>
            <Field label="Change to"><Select value={fix.to} onChange={(e) => setFix({ ...fix, to: e.target.value as AttendanceStatus })}>{(["PRESENT", "ABSENT", "EXCUSED"] as const).map((v) => <option key={v} value={v}>{ATT_LABEL[v]}</option>)}</Select></Field>
            <Field label="Reason"><Textarea value={why} onChange={(e) => setWhy(e.target.value)} /></Field>
            <div className="flex justify-end gap-2"><Btn variant="secondary" onClick={() => setFix(null)}>Cancel</Btn><Btn onClick={() => { if (done(disputes.requestCorrection(s.id, fix.studentId, fix.to, why))) { setFix(null); setWhy(""); } }}>Send to HOD</Btn></div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

/* ───────────── classes ───────────── */
function CancelModal({ s, onClose }: { s: ClassSession | null; onClose: () => void }) {
  const [why, setWhy] = useState("");
  return (
    <Modal open={!!s} onClose={onClose} title="Cancel this class">
      <div className="space-y-4">
        <p>Students are not marked absent for a cancelled class and it does not count toward attendance.</p>
        <Field label="Reason"><Textarea value={why} onChange={(e) => setWhy(e.target.value)} /></Field>
        <div className="flex justify-end gap-2"><Btn variant="secondary" onClick={onClose}>Keep class</Btn><Btn variant="danger" onClick={() => { if (s && done(sessions.cancel(s.id, why))) { setWhy(""); onClose(); } }}>Cancel class</Btn></div>
      </div>
    </Modal>
  );
}
export function TeacherClasses() {
  const { d, me } = useCtx();
  const [open, setOpen] = useState<string | null>(null);
  const [cancel, setCancel] = useState<ClassSession | null>(null);
  const [tab, setTab] = useState<"today" | "upcoming" | "past">("today");
  const mine = d.sessions.filter((s) => s.actualTeacherId === me.id);
  const rows = {
    today: mine.filter((s) => s.date === DEMO_TODAY),
    upcoming: mine.filter((s) => s.date > DEMO_TODAY && s.date <= addDays(DEMO_TODAY, 14)),
    past: mine.filter((s) => s.date < DEMO_TODAY).sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start)).slice(0, 20),
  };
  const list = rows[tab].sort((a, b) => (tab === "past" ? 0 : (a.date + a.start).localeCompare(b.date + b.start)));
  const openSession = open ? byId(d.sessions, open) : null;
  return (
    <>
      <PageHeader title="Classes" subtitle="Start a class, take attendance, then submit it.">
        <Segmented label="Show" value={tab} onChange={setTab} options={[{ value: "today", label: "Today", count: rows.today.length }, { value: "upcoming", label: "Next 2 weeks" }, { value: "past", label: "Recent" }]} />
      </PageHeader>
      <Card>
        {list.length === 0 ? <Empty icon={DoorOpen} title="No classes here">Nothing is scheduled for this view.</Empty> : (
          <ul className="divide-y divide-line">
            {list.map((s) => {
              const st = effectiveStatus(d, s);
              return (
                <SessionRow key={s.id} d={d} s={s} who="section">
                  {tab !== "today" ? <span className="text-xs text-muted">{fmtShort(s.date)}</span> : null}
                  {st === "SCHEDULED" && s.date === DEMO_TODAY ? <Btn size="sm" onClick={() => done(sessions.start(s.id))}><Play aria-hidden className="size-4" />Start</Btn> : null}
                  {st === "SCHEDULED" ? <Btn size="sm" variant="ghost" onClick={() => setCancel(s)}>Cancel</Btn> : null}
                  {st === "ACTIVE" ? <Btn size="sm" onClick={() => setOpen(s.id)}>Open register</Btn> : null}
                  {st === "SUBMITTED" || st === "LOCKED" ? <Btn size="sm" variant="secondary" onClick={() => setOpen(s.id)}>View</Btn> : null}
                </SessionRow>
              );
            })}
          </ul>
        )}
      </Card>
      <Callout tone="info">Attendance opens 15 minutes before a class. If you have not started it 30 minutes after its start time, it is marked missed. Submitted registers lock after {d.settings.lockWindowHours} hours.</Callout>
      <Modal open={!!openSession} onClose={() => setOpen(null)} title="Class register" wide>
        {openSession ? <ClassRegister s={openSession} onClose={() => setOpen(null)} /> : null}
      </Modal>
      <CancelModal s={cancel} onClose={() => setCancel(null)} />
    </>
  );
}

/* ───────────── dashboard ───────────── */
export function TeacherDashboard() {
  const { d, me } = useCtx();
  const today = d.sessions.filter((s) => s.actualTeacherId === me.id && s.date === DEMO_TODAY).sort((a, b) => a.start.localeCompare(b.start));
  const toReview = d.disputes.filter((x) => x.status === "OPEN" && stageReviewer(d, x.id) === me.id);
  const unpublished = d.assessments.filter((a) => !a.published && d.slots.some((sl) => sl.teacherId === me.id && sl.subjectId === a.subjectId && sl.sectionId === a.sectionId));
  const toVerify = d.assignments.filter((a) => a.createdBy === me.id).reduce((n, a) => n + Object.values(a.completions).filter((c) => c.state === "VIEWED").length, 0);
  const proxies = d.sessions.filter((s) => s.type === "PROXY" && s.actualTeacherId === me.id && s.scheduledTeacherId !== me.id && s.date >= DEMO_TODAY);
  const sections = new Set(d.slots.filter((s) => s.teacherId === me.id).map((s) => s.sectionId));
  const live = today.find((s) => s.status === "ACTIVE");
  const marked = new Set(d.sessions.filter((s) => (s.actualTeacherId === me.id || s.scheduledTeacherId === me.id) && s.status !== "CANCELLED").map((s) => s.date));
  const classesToday = today.filter((s) => s.status !== "CANCELLED").length;
  return (
    <>
      {live ? <Callout tone="good" title={`${subjectOf(d, live)?.name} is open`}>Attendance is being taken. <Link href="/teacher/classes" className="font-semibold underline">Open the register</Link></Callout> : null}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-6">
          <Hero eyebrow={`${byId(d.departments, me.deptId)?.name ?? ""} · ${fmtShort(DEMO_TODAY)}`} title={`${greeting(d.now)}, ${me.name.replace(/^Dr\.?\s+|^Prof\.?\s+/, "").split(" ")[0]}!`}>
            <p>{classesToday === 0 ? "No classes today." : `${classesToday} ${classesToday === 1 ? "class" : "classes"} today.`} {toReview.length ? `${toReview.length} ${toReview.length === 1 ? "dispute needs" : "disputes need"} your decision.` : "No disputes waiting."}</p>
            <Link href="/teacher/classes" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-[14px] font-semibold text-white transition-[background-color,transform] hover:bg-primary-strong active:scale-[0.97]">Go to my classes <ArrowRight aria-hidden className="size-4" /></Link>
          </Hero>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard i={1} icon={DoorOpen} label="Classes today" value={classesToday} note={`${sections.size} sections taught`} tone="blue" href="/teacher/classes" />
            <StatCard i={2} icon={Flag} label="Disputes to review" value={toReview.length} note={toReview.length ? "Waiting for you" : "All clear"} tone={toReview.length ? "amber" : "green"} href="/teacher/disputes" />
            <StatCard i={3} icon={ClipboardList} label="Assignments to verify" value={toVerify} note="Viewed, not verified" tone={toVerify ? "amber" : "green"} href="/teacher/assignments" />
            <StatCard i={4} icon={BookOpenCheck} label="Marks unpublished" value={unpublished.length} note={unpublished[0]?.title ?? "Nothing pending"} tone={unpublished.length ? "violet" : "green"} href="/teacher/marks" />
          </div>
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <Card i={2}>
              <CardHeader title="Today's classes" href="/teacher/classes" action="Manage" />
              {today.length === 0 ? <Empty icon={DoorOpen} title="No classes today" /> : <ul className="divide-y divide-line">{today.map((s) => <SessionRow key={s.id} d={d} s={s} who="section" />)}</ul>}
            </Card>
            <Card i={3}>
              <CardHeader title="Needs your attention" />
              <ul className="space-y-3">
                <li className="flex justify-between gap-2"><Link href="/teacher/disputes" className="font-medium text-link hover:underline">Attendance disputes</Link><Badge tone={toReview.length ? "amber" : "green"}>{toReview.length}</Badge></li>
                <li className="flex justify-between gap-2"><Link href="/teacher/marks" className="font-medium text-link hover:underline">Unpublished marks</Link><Badge tone={unpublished.length ? "violet" : "green"}>{unpublished.length}</Badge></li>
                <li className="flex justify-between gap-2"><Link href="/teacher/leave" className="font-medium text-link hover:underline">Proxy classes assigned to you</Link><Badge tone={proxies.length ? "violet" : "gray"}>{proxies.length}</Badge></li>
                {coordinatedSections(d, me.id).length ? <li className="flex justify-between gap-2"><Link href="/teacher/coordinator" className="font-medium text-link hover:underline">Student leave to approve</Link><Badge tone="amber">{d.leaves.filter((l) => l.routedTo === me.id && l.status === "PENDING").length}</Badge></li> : null}
              </ul>
            </Card>
          </div>
        </div>
        <aside aria-label="Calendar" className="min-w-0 space-y-6">
          <Card i={1}><MiniCalendar today={DEMO_TODAY} marked={marked} /></Card>
        </aside>
      </div>
    </>
  );
}

/* ───────────── timetable ───────────── */
export function TeacherTimetable() {
  const { d, me } = useCtx();
  return (
    <>
      <PageHeader title="Timetable" subtitle="Your classes, including proxies you have been given." />
      <WeekTimetable d={d} who="section" pick={(s) => s.actualTeacherId === me.id || s.scheduledTeacherId === me.id} />
    </>
  );
}

/* ───────────── marks ───────────── */
export function TeacherMarks() {
  const { d, me } = useCtx();
  const mine = d.assessments.filter((a) => d.slots.some((sl) => sl.teacherId === me.id && sl.subjectId === a.subjectId && sl.sectionId === a.sectionId));
  const [id, setId] = useState(mine.find((a) => !a.published)?.id ?? mine[0]?.id ?? "");
  const a = byId(d.assessments, id);
  const [draft, setDraft] = useState<{ id: string; base: number; scores: Record<string, string> } | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const cur = draft && draft.id === a?.id ? draft : a ? { id: a.id, base: a.version, scores: Object.fromEntries(Object.entries(a.scores).map(([k, v]) => [k, v === null ? "" : String(v)])) } : null;
  const stale = !!a && !!draft && draft.id === a.id && draft.base !== a.version;
  const [nf, setNf] = useState({ combo: "", title: "", max: 20 });
  const combos = [...new Map(d.slots.filter((s) => s.teacherId === me.id).map((s) => [`${s.sectionId}|${s.subjectId}`, s])).values()];
  const students = a ? d.users.filter((u) => u.id in a.scores).sort((x, y) => (x.roll ?? "").localeCompare(y.roll ?? "")) : [];
  const filled = cur ? Object.values(cur.scores).filter((v) => v.trim() !== "").length : 0;

  function save() {
    if (!a || !cur) return;
    const scores: Record<string, number | null> = {};
    for (const [k, v] of Object.entries(cur.scores)) scores[k] = v.trim() === "" ? null : Number(v);
    const r = marks.save(a.id, cur.base, scores);
    if (done(r)) setDraft(null);
  }
  return (
    <>
      <PageHeader title="Marks" subtitle="Enter marks, then publish when everyone has a mark.">
        <Btn onClick={() => { setNf({ combo: `${combos[0]?.sectionId}|${combos[0]?.subjectId}`, title: "", max: 20 }); setNewOpen(true); }} disabled={!combos.length}>New assessment</Btn>
      </PageHeader>
      {mine.length === 0 ? <Card><Empty icon={BookOpenCheck} title="No assessments">Create one for a section you teach.</Empty></Card> : (
        <>
          <Field label="Assessment" className="max-w-xl">
            <Select value={id} onChange={(e) => { setId(e.target.value); setDraft(null); }}>
              {mine.map((x) => <option key={x.id} value={x.id}>{subjectName(d, x.subjectId)} · {x.title} · {sectionLabel(d, x.sectionId)}{x.published ? " (published)" : ""}</option>)}
            </Select>
          </Field>
          {a && cur ? (
            <Card className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><h2 className="text-[15px] font-semibold">{a.title}</h2><p className="text-muted">Out of {a.max} · {filled}/{students.length} entered · version {a.version}</p></div>
                {a.published ? <Badge tone="green">Published</Badge> : <Badge tone="amber">Draft</Badge>}
              </div>
              {stale ? <Callout tone="warn" title="These marks changed in another window">Your edits are based on an older version, so saving will be refused. <button type="button" className="font-semibold underline" onClick={() => setDraft(null)}>Discard my edits and reload</button></Callout> : null}
              <DataTable label="Marks entry" head={["Student", "Roll", `Marks (max ${a.max})`]}>
                {students.map((u) => {
                  const raw = cur.scores[u.id] ?? "";
                  const bad = raw !== "" && (Number(raw) < 0 || Number(raw) > a.max || Number.isNaN(Number(raw)));
                  return (
                    <tr key={u.id}>
                      <Td className="font-medium">{u.name}</Td>
                      <Td className="text-muted">{u.roll}</Td>
                      <Td>
                        <input aria-label={`Marks for ${u.name}`} aria-invalid={bad} inputMode="decimal" disabled={a.published} value={raw} onChange={(e) => setDraft({ ...cur, scores: { ...cur.scores, [u.id]: e.target.value } })} className={cx("min-h-10 w-24 rounded-lg border bg-surface px-2.5 tabular-nums disabled:bg-canvas", bad ? "border-bad" : "border-line")} />
                        {bad ? <span role="alert" className="ml-2 text-xs text-bad">0–{a.max}</span> : null}
                      </Td>
                    </tr>
                  );
                })}
              </DataTable>
              {!a.published ? (
                <div className="flex flex-wrap justify-end gap-2">
                  <Btn variant="secondary" onClick={save} disabled={!draft || stale}>Save draft</Btn>
                  <Btn onClick={() => { if (draft) { const r = marks.save(a.id, cur.base, Object.fromEntries(Object.entries(cur.scores).map(([k, v]) => [k, v.trim() === "" ? null : Number(v)]))); if (!done(r)) return; setDraft(null); } done(marks.publish(a.id)); }} disabled={stale}>Publish to students</Btn>
                </div>
              ) : <p className="text-xs text-muted">Published marks are read-only.</p>}
            </Card>
          ) : null}
        </>
      )}
      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="New assessment">
        <div className="space-y-4">
          <Field label="Subject and section"><Select value={nf.combo} onChange={(e) => setNf({ ...nf, combo: e.target.value })}>{combos.map((c) => <option key={`${c.sectionId}|${c.subjectId}`} value={`${c.sectionId}|${c.subjectId}`}>{subjectName(d, c.subjectId)} · {sectionLabel(d, c.sectionId)}</option>)}</Select></Field>
          <Field label="Title"><Input value={nf.title} onChange={(e) => setNf({ ...nf, title: e.target.value })} placeholder="e.g. Quiz 1" /></Field>
          <Field label="Maximum marks"><Input type="number" min={1} value={nf.max} onChange={(e) => setNf({ ...nf, max: Number(e.target.value) })} /></Field>
          <div className="flex justify-end gap-2"><Btn variant="secondary" onClick={() => setNewOpen(false)}>Cancel</Btn><Btn onClick={() => { const [sectionId, subjectId] = nf.combo.split("|"); const r = marks.create({ sectionId: sectionId!, subjectId: subjectId!, title: nf.title, max: nf.max }); if (done(r)) { setId(r.data); setDraft(null); setNewOpen(false); } }}>Create</Btn></div>
        </div>
      </Modal>
    </>
  );
}

/* ───────────── assignments ───────────── */
export function TeacherAssignments() {
  const { d, me } = useCtx();
  const mine = d.assignments.filter((a) => a.createdBy === me.id).sort((a, b) => a.due.localeCompare(b.due));
  const combos = [...new Map(d.slots.filter((s) => s.teacherId === me.id).map((s) => [`${s.sectionId}|${s.subjectId}`, s])).values()];
  const [verify, setVerify] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [sure, setSure] = useState(false);
  const [create, setCreate] = useState(false);
  const [f, setF] = useState({ combo: "", title: "", details: "", due: addDays(DEMO_TODAY, 7) });
  const a = byId(d.assignments, verify);
  const need = a ? Object.entries(a.completions).filter(([, c]) => c.state !== "VERIFIED").map(([id]) => id) : [];
  return (
    <>
      <PageHeader title="Assignments" subtitle="Set work, collect it in person, then mark it verified here.">
        <Btn onClick={() => { setF({ combo: `${combos[0]?.sectionId}|${combos[0]?.subjectId}`, title: "", details: "", due: addDays(DEMO_TODAY, 7) }); setCreate(true); }} disabled={!combos.length}>New assignment</Btn>
      </PageHeader>
      {mine.length === 0 ? <Card><Empty icon={ClipboardList} title="No assignments yet">Create one for a section you teach.</Empty></Card> : (
        <ul className="space-y-3">
          {mine.map((x) => {
            const all = Object.values(x.completions);
            const ver = all.filter((c) => c.state === "VERIFIED").length;
            return (
              <li key={x.id}>
                <Card className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div><h2 className="text-[15px] font-semibold">{x.title}</h2><p className="text-muted">{subjectName(d, x.subjectId)} · {sectionLabel(d, x.sectionId)} · due {fmtDate(x.due)}</p></div>
                    <Btn size="sm" variant="secondary" onClick={() => { setVerify(x.id); setPicked([]); setSure(false); }}>Verify submissions</Btn>
                  </div>
                  <div><p className="mb-1 flex justify-between text-[13px]"><span>{all.filter((c) => c.state !== "NOT_VIEWED").length} viewed</span><span className="font-semibold">{ver}/{all.length} verified</span></p><Bar value={all.length ? (ver / all.length) * 100 : 0} tone="green" label={`${x.title} verified`} /></div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      <Modal open={!!a} onClose={() => setVerify(null)} title={a ? `Verify: ${a.title}` : ""} wide>
        {a ? (
          <div className="space-y-4">
            <Callout>Only tick students whose work you have physically checked.</Callout>
            <ul className="divide-y divide-line rounded-xl border border-line">
              {Object.entries(a.completions).map(([sid, c]) => (
                <li key={sid} className="flex items-center gap-3 px-3 py-2.5">
                  <input id={`v-${sid}`} type="checkbox" disabled={c.state === "VERIFIED"} checked={c.state === "VERIFIED" || picked.includes(sid)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, sid] : p.filter((x) => x !== sid)))} className="size-5 accent-primary" />
                  <label htmlFor={`v-${sid}`} className="min-w-0 flex-1"><span className="block truncate font-medium">{nameOf(d, sid)}</span><span className="text-xs text-muted">{byId(d.users, sid)?.roll}</span></label>
                  <Badge tone={c.state === "VERIFIED" ? "green" : c.state === "VIEWED" ? "blue" : "gray"}>{c.state === "VERIFIED" ? "Verified" : c.state === "VIEWED" ? "Viewed" : "Not viewed"}</Badge>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-2"><Btn size="sm" variant="secondary" onClick={() => setPicked(need)} disabled={!need.length}>Select all pending</Btn></div>
              {picked.length > 1 ? <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="size-4 accent-primary" />I have checked all {picked.length} submissions</label> : null}
              <Btn disabled={!picked.length} onClick={() => { if (done(assignments.verify(a.id, picked, sure))) { setPicked([]); setSure(false); } }}>Verify {picked.length || ""} selected</Btn>
            </div>
          </div>
        ) : null}
      </Modal>
      <Modal open={create} onClose={() => setCreate(false)} title="New assignment">
        <div className="space-y-4">
          <Field label="Subject and section"><Select value={f.combo} onChange={(e) => setF({ ...f, combo: e.target.value })}>{combos.map((c) => <option key={`${c.sectionId}|${c.subjectId}`} value={`${c.sectionId}|${c.subjectId}`}>{subjectName(d, c.subjectId)} · {sectionLabel(d, c.sectionId)}</option>)}</Select></Field>
          <Field label="Title"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field label="Details"><Textarea value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} /></Field>
          <Field label="Due date"><Input type="date" min={DEMO_TODAY} value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} /></Field>
          <div className="flex justify-end gap-2"><Btn variant="secondary" onClick={() => setCreate(false)}>Cancel</Btn><Btn onClick={() => { const [sectionId, subjectId] = f.combo.split("|"); if (done(assignments.create({ sectionId: sectionId!, subjectId: subjectId!, title: f.title, details: f.details, due: f.due }))) setCreate(false); }}>Post assignment</Btn></div>
        </div>
      </Modal>
    </>
  );
}

/* ───────────── disputes (teacher and coordinator reviews) ───────────── */
/** Escalation needs a different teacher who coordinates the section. */
const coordinatedElsewhere = (d: DemoState, sectionId: string, meId: string) => {
  const cc = coordinatorOf(d, sectionId);
  return !!cc && cc !== meId;
};
export function ReviewDisputes() {
  const { d, me } = useCtx();
  const [act, setAct] = useState<{ id: string; action: "ACCEPT" | "REJECT" | "ESCALATE" } | null>(null);
  const [note, setNote] = useState("");
  const open = d.disputes.filter((x) => x.status === "OPEN" && stageReviewer(d, x.id) === me.id);
  const mine = d.corrections.filter((c) => c.requestedBy === me.id);
  const toApprove = d.corrections.filter((c) => c.status === "PENDING" && me.id === correctionApprover(d, byId(d.sessions, c.sessionId)!.sectionId, c.requestedBy).userId);
  const dp = byId(d.disputes, act?.id);
  const LABEL = { ACCEPT: "Accept dispute", REJECT: "Reject dispute", ESCALATE: "Escalate" } as const;
  return (
    <>
      <PageHeader title="Disputes" subtitle="Students can challenge an absent or excused record. The class teacher decides first; the class coordinator has the final say." />
      {open.length === 0 ? <Card><Empty icon={CheckCircle2} title="Nothing to review">New disputes assigned to you appear here.</Empty></Card> : (
        <ul className="space-y-3">
          {open.map((x) => {
            const s = byId(d.sessions, x.sessionId)!;
            const stage = x.stage === "TEACHER" ? "as the class teacher" : "as class coordinator (final decision)";
            return (
              <li key={x.id}>
                <Card className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div><h2 className="text-[15px] font-semibold">{nameOf(d, x.studentId)} · {subjectOf(d, s)?.name}</h2><p className="text-muted">{fmtShort(s.date)} {s.start} · recorded {titleCase(x.fromStatus)} · you review {stage}</p></div>
                    <Badge tone="blue">Open</Badge>
                  </div>
                  <p className="rounded-xl bg-canvas p-3">“{x.reason}”</p>
                  {x.history.length > 1 ? <ul className="space-y-1 border-l-2 border-line pl-3 text-[13px] text-muted">{x.history.slice(1).map((h, i) => <li key={i}>{nameOf(d, h.actorId)} {h.action.toLowerCase()}: {h.note}</li>)}</ul> : null}
                  <div className="flex flex-wrap gap-2">
                    <Btn onClick={() => { setAct({ id: x.id, action: "ACCEPT" }); setNote(""); }}>Accept</Btn>
                    <Btn variant="secondary" onClick={() => { setAct({ id: x.id, action: "REJECT" }); setNote(""); }}>Reject</Btn>
                    {x.stage === "TEACHER" && coordinatedElsewhere(d, s.sectionId, me.id) ? <Btn variant="ghost" onClick={() => { setAct({ id: x.id, action: "ESCALATE" }); setNote(""); }}>Escalate</Btn> : null}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      {toApprove.length ? (
        <Card>
          <CardHeader title={`Corrections waiting for your approval (${toApprove.length})`} />
          <ul className="divide-y divide-line">
            {toApprove.map((c) => {
              const s = byId(d.sessions, c.sessionId)!;
              return (
                <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0"><p className="font-semibold">{nameOf(d, c.studentId)} → {titleCase(c.toStatus)}</p><p className="text-muted">{subjectOf(d, s)?.name} · {fmtShort(s.date)} · requested by {nameOf(d, c.requestedBy)}</p><p className="text-xs text-muted">“{c.reason}”</p></div>
                  <div className="flex gap-2"><Btn size="sm" onClick={() => done(disputes.decideCorrection(c.id, true))}>Approve</Btn><Btn size="sm" variant="secondary" onClick={() => done(disputes.decideCorrection(c.id, false))}>Decline</Btn></div>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}
      {mine.length ? (
        <Card>
          <CardHeader title="Corrections you requested" />
          <ul className="divide-y divide-line">
            {mine.map((c) => <li key={c.id} className="flex flex-wrap justify-between gap-2 py-2.5"><span>{nameOf(d, c.studentId)} → {titleCase(c.toStatus)} · {subjectName(d, byId(d.sessions, c.sessionId)!.subjectId)}</span><Badge tone={LEAVE_TONE[c.status]}>{titleCase(c.status)}</Badge></li>)}
          </ul>
        </Card>
      ) : null}
      <Modal open={!!act && !!dp} onClose={() => setAct(null)} title={act ? LABEL[act.action] : ""}>
        {act ? (
          <div className="space-y-4">
            {act.action === "ACCEPT" ? <p>The record is corrected to present and the change is logged. If the register is already locked it goes to the HOD for approval.</p> : null}
            <Field label="Note for the student" hint="They will see this."><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            <div className="flex justify-end gap-2"><Btn variant="secondary" onClick={() => setAct(null)}>Cancel</Btn><Btn variant={act.action === "REJECT" ? "danger" : "primary"} onClick={() => { if (done(disputes.resolve(act.id, act.action, note))) setAct(null); }}>{LABEL[act.action]}</Btn></div>
          </div>
        ) : null}
      </Modal>
    </>
  );
}

/* ───────────── leave & proxy ───────────── */
export function TeacherLeave() {
  const { d, me } = useCtx();
  const taking = d.sessions.filter((s) => s.type === "PROXY" && s.actualTeacherId === me.id && s.scheduledTeacherId !== me.id && s.date >= DEMO_TODAY).sort((a, b) => a.date.localeCompare(b.date));
  const covered = d.sessions.filter((s) => s.type === "PROXY" && s.scheduledTeacherId === me.id && s.actualTeacherId !== me.id && s.date >= DEMO_TODAY).sort((a, b) => a.date.localeCompare(b.date));
  return (
    <>
      <PageHeader title="Leave & proxy" subtitle="Your leave goes to your HOD, who arranges cover." />
      <MyLeaves />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Proxy classes you are taking" />
          {taking.length === 0 ? <Empty icon={Users} title="None assigned">When your HOD gives you a colleague&apos;s class it shows up here.</Empty> : <ul className="divide-y divide-line">{taking.map((s) => <SessionRow key={s.id} d={d} s={s} who="section"><span className="text-xs text-muted">{fmtShort(s.date)}</span></SessionRow>)}</ul>}
        </Card>
        <Card>
          <CardHeader title="Your classes someone else covers" />
          {covered.length === 0 ? <Empty icon={Plane} title="None">Approved leave days with a proxy appear here.</Empty> : <ul className="divide-y divide-line">{covered.map((s) => <li key={s.id} className="flex flex-wrap justify-between gap-2 py-2.5"><span><strong>{subjectOf(d, s)?.name}</strong> · {fmtShort(s.date)} {s.start}</span><Badge tone="violet">{nameOf(d, s.actualTeacherId)}</Badge></li>)}</ul>}
        </Card>
      </div>
    </>
  );
}

/* ───────────── coordinator ───────────── */
export function TeacherCoordinator() {
  const { d, me } = useCtx();
  const secs = coordinatedSections(d, me.id);
  const pending = d.leaves.filter((l) => l.routedTo === me.id);
  const [dec, setDec] = useState<{ id: string; to: "APPROVED" | "REJECTED" } | null>(null);
  const [note, setNote] = useState("");
  return (
    <>
      <PageHeader title="My section" subtitle="As class coordinator you approve student leave and see how the section is doing." />
      <Card>
        <CardHeader title="Student leave requests" />
        {pending.length === 0 ? <Empty icon={Plane} title="No requests">Student leave routed to you will show here.</Empty> : (
          <ul className="divide-y divide-line">
            {pending.map((l) => (
              <li key={l.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0"><p className="font-semibold">{nameOf(d, l.applicantId)} · {l.kind}</p><p className="text-muted">{fmtDate(l.from)}{l.to !== l.from ? ` – ${fmtDate(l.to)}` : ""} · {l.reason}</p></div>
                {l.status === "PENDING" ? <div className="flex gap-2"><Btn size="sm" onClick={() => { setDec({ id: l.id, to: "APPROVED" }); setNote(""); }}>Approve</Btn><Btn size="sm" variant="secondary" onClick={() => { setDec({ id: l.id, to: "REJECTED" }); setNote(""); }}>Reject</Btn></div> : <Badge tone={LEAVE_TONE[l.status]}>{titleCase(l.status)}</Badge>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {secs.map((sid) => {
        const students = d.users.filter((u) => u.role === "student" && currentSectionOf(d, u.id) === sid);
        return (
          <Card key={sid}>
            <CardHeader title={`${sectionLabel(d, sid)} · ${students.length} students`} />
            <DataTable label="Section attendance" head={["Student", "Roll", "Attendance", "Status"]}>
              {students.map((u) => {
                const t = tally(d, u.id);
                return (
                  <tr key={u.id}>
                    <Td className="font-medium">{u.name}</Td><Td className="text-muted">{u.roll}</Td>
                    <Td><span className="tabular-nums">{t.pct === null ? "—" : `${t.pct}%`}</span></Td>
                    <Td>{u.status !== "ACTIVE" ? <Badge tone="red">{titleCase(u.status)}</Badge> : t.pct !== null && t.pct < 75 ? <Badge tone={pctTone(t.pct)}>Below 75%</Badge> : <Badge tone="green">OK</Badge>}</Td>
                  </tr>
                );
              })}
            </DataTable>
          </Card>
        );
      })}
      <Modal open={!!dec} onClose={() => setDec(null)} title={dec?.to === "APPROVED" ? "Approve leave" : "Reject leave"}>
        <div className="space-y-4">
          <Field label="Note (optional)"><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="flex justify-end gap-2"><Btn variant="secondary" onClick={() => setDec(null)}>Cancel</Btn><Btn variant={dec?.to === "REJECTED" ? "danger" : "primary"} onClick={() => { if (dec && done(leaves.decide(dec.id, dec.to, note))) setDec(null); }}>{dec?.to === "APPROVED" ? "Approve" : "Reject"}</Btn></div>
        </div>
      </Modal>
    </>
  );
}

export function TeacherViews({ slug }: { slug: string }) {
  switch (slug) {
    case "": return <TeacherDashboard />;
    case "classes": return <TeacherClasses />;
    case "timetable": return <TeacherTimetable />;
    case "marks": return <TeacherMarks />;
    case "assignments": return <TeacherAssignments />;
    case "disputes": return <ReviewDisputes />;
    case "leave": return <TeacherLeave />;
    case "coordinator": return <TeacherCoordinator />;
    case "announcements": return <AnnouncementsView role="teacher" />;
    case "notifications": return <NotificationsView role="teacher" />;
    default: return <ProfileView role="teacher" />;
  }
}
