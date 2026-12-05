import type { Metadata } from "next";
import { LoginView } from "@/components/views/login";

export const metadata: Metadata = { title: "Sign in" };

export default function Home() {
  return <LoginView />;
}
