import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SLUGS, ROLES, isRole } from "@/components/shell/nav";
import { RoleViews } from "@/components/views";

export function generateStaticParams() {
  return ROLES.flatMap((role) => SLUGS[role].map((s) => ({ role, slug: s ? [s] : [] })));
}

async function Inner({ params }: { params: PageProps<"/[role]/[[...slug]]">["params"] }) {
  const { role, slug } = await params;
  const key = slug?.[0] ?? "";
  if (!isRole(role) || (slug?.length ?? 0) > 1 || !SLUGS[role].includes(key)) notFound();
  return <RoleViews role={role} slug={key} />;
}

export default function Page(props: PageProps<"/[role]/[[...slug]]">) {
  return (
    <Suspense fallback={null}>
      <Inner params={props.params} />
    </Suspense>
  );
}
