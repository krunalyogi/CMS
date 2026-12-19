import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main" className="grid min-h-dvh place-items-center bg-canvas px-6">
      <div className="max-w-sm text-center">
        <p className="text-[13px] font-medium text-muted">Page not found</p>
        <h1 className="mt-2 text-[24px] font-semibold tracking-tight">This address does not exist</h1>
        <p className="mt-2 text-muted">The link may be old, or the page moved. Start again from the sign-in page.</p>
        <Link href="/" className="mt-6 inline-flex min-h-10 items-center rounded-lg bg-primary px-4 font-medium text-on-primary hover:bg-primary-strong">Go to sign in</Link>
      </div>
    </main>
  );
}
