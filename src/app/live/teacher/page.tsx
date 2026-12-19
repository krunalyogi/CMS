import type { Metadata } from "next";
import { TeacherLive } from "@/components/live/teacher-live";

export const metadata: Metadata = { title: "Live classroom, teacher" };
export default function Page() {
  return <TeacherLive />;
}
