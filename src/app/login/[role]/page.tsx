import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LoginView } from "@/components/views/login";
import { ROLES, ROLE_LABEL, isRole } from "@/components/shell/nav";

export function generateStaticParams() {
  return ROLES.map((role) => ({ role }));
}

export async function generateMetadata({ params }: PageProps<"/login/[role]">): Promise<Metadata> {
  const { role } = await params;
  return { title: isRole(role) ? `${ROLE_LABEL[role]} sign in` : "Sign in" };
}

export default async function LoginPage({ params }: PageProps<"/login/[role]">) {
  const { role } = await params;
  if (!isRole(role)) notFound();
  return <LoginView role={role} />;
}
