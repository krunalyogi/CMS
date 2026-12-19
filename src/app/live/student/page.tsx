import type { Metadata } from "next";
import { StudentLive } from "@/components/live/student-live";

export const metadata: Metadata = { title: "Live classroom, student" };
export default function Page() {
  return <StudentLive />;
}
