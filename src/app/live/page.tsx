import type { Metadata } from "next";
import { ArrowRight, QrCode, ScanLine } from "lucide-react";
import Link from "next/link";
import { LiveShell } from "@/components/live/live-ui";

export const metadata: Metadata = { title: "Live classroom" };

export default function Page() {
  return (
    <LiveShell>
      <header>
        <h1 className="text-[26px] font-semibold tracking-tight">Live QR attendance</h1>
        <p className="mt-1 max-w-xl text-muted">A working prototype on a real server. Open the teacher page on one phone and the student page on another. The student shows a QR code, the teacher scans it with the camera, and both phones update within two seconds.</p>
      </header>
      <ul className="grid gap-3 sm:grid-cols-2">
        <li>
          <Link href="/live/teacher" className="group flex h-full flex-col rounded-xl border border-line bg-surface p-5 transition-colors hover:border-primary/40">
            <ScanLine aria-hidden className="size-5 text-primary" />
            <span className="mt-3 font-semibold">I am the teacher</span>
            <span className="mt-1 text-[13px] text-muted">Start attendance and scan with this phone&apos;s camera.</span>
            <span className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-link">Open teacher page <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" /></span>
          </Link>
        </li>
        <li>
          <Link href="/live/student" className="group flex h-full flex-col rounded-xl border border-line bg-surface p-5 transition-colors hover:border-primary/40">
            <QrCode aria-hidden className="size-5 text-primary" />
            <span className="mt-3 font-semibold">I am a student</span>
            <span className="mt-1 text-[13px] text-muted">Register this phone once, then show your QR code in class.</span>
            <span className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-link">Open student page <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" /></span>
          </Link>
        </li>
      </ul>
      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="font-semibold">Why a copied QR code does not work</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
          <li>Each code carries a one-time number from the server that expires in 20 seconds and works once.</li>
          <li>It is signed by a private key that was made on the student&apos;s registered phone and cannot be copied off it.</li>
          <li>The teacher scans in the room, so the student has to be there in person.</li>
        </ul>
      </section>
    </LiveShell>
  );
}
