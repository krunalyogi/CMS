"use client";

import type { Role } from "@/lib/domain/types";
import { AdminViews } from "./admin";
import { HodViews } from "./hod";
import { StudentViews } from "./student";
import { TeacherViews } from "./teacher";

export function RoleViews({ role, slug }: { role: Role; slug: string }) {
  if (role === "student") return <StudentViews slug={slug} />;
  if (role === "teacher") return <TeacherViews slug={slug} />;
  if (role === "hod") return <HodViews slug={slug} />;
  return <AdminViews slug={slug} />;
}
