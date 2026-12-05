import { notFound } from "next/navigation";
import { PortalFrame } from "@/components/shell/portal-frame";
import { isRole } from "@/components/shell/nav";

export default async function RoleLayout({ children, params }: LayoutProps<"/[role]">) {
  const { role } = await params;
  if (!isRole(role)) notFound();
  return <PortalFrame role={role}>{children}</PortalFrame>;
}

export { generateStaticParams } from "@/components/shell/params";
