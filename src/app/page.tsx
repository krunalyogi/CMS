import type { Metadata } from "next";
import { RoleChooser } from "@/components/views/login";

export const metadata: Metadata = { title: "Sign in" };

export default function Home() {
  return <RoleChooser />;
}
