import {
  Bell, BookOpenCheck, CalendarClock, CalendarDays, ClipboardCheck, ClipboardList, FileBarChart, FileClock, GraduationCap, LayoutDashboard, Layers, Megaphone, MessageSquareWarning, QrCode, ScrollText, Settings2, ShieldCheck, Trophy, UserCog, UserRound, UsersRound, Plane, Network, ListChecks, UserCheck,
} from "lucide-react";
import type { ComponentType } from "react";
import type { LucideProps } from "lucide-react";
import type { Role } from "@/lib/domain/types";

export type NavItem = { slug: string; label: string; icon: ComponentType<LucideProps>; /** Shown in the mobile bottom bar (max 4 per role); the rest go into "More". */ primary?: boolean; coordinatorOnly?: boolean };

export const ROLES: Role[] = ["student", "teacher", "hod", "admin"];
export const isRole = (v: string): v is Role => (ROLES as string[]).includes(v);
export const ROLE_LABEL: Record<Role, string> = { student: "Student", teacher: "Teacher", hod: "Head of Department", admin: "Administrator" };

export const NAV: Record<Role, NavItem[]> = {
  student: [
    { slug: "", label: "Dashboard", icon: LayoutDashboard, primary: true },
    { slug: "timetable", label: "Timetable", icon: CalendarDays, primary: true },
    { slug: "attendance", label: "Attendance", icon: ClipboardCheck, primary: true },
    { slug: "qr", label: "QR check-in", icon: QrCode, primary: true },
    { slug: "marks", label: "Marks", icon: BookOpenCheck },
    { slug: "assignments", label: "Assignments", icon: ClipboardList },
    { slug: "leave", label: "Leave", icon: Plane },
    { slug: "disputes", label: "Disputes", icon: MessageSquareWarning },
    { slug: "playground", label: "Playground", icon: Trophy },
    { slug: "announcements", label: "Announcements", icon: Megaphone },
    { slug: "notifications", label: "Notifications", icon: Bell },
    { slug: "profile", label: "Profile & devices", icon: UserRound },
  ],
  teacher: [
    { slug: "", label: "Dashboard", icon: LayoutDashboard, primary: true },
    { slug: "classes", label: "Classes", icon: UserCheck, primary: true },
    { slug: "timetable", label: "Timetable", icon: CalendarDays, primary: true },
    { slug: "marks", label: "Marks", icon: BookOpenCheck, primary: true },
    { slug: "assignments", label: "Assignments", icon: ClipboardList },
    { slug: "disputes", label: "Disputes", icon: MessageSquareWarning },
    { slug: "leave", label: "Leave & proxy", icon: Plane },
    { slug: "coordinator", label: "My section", icon: UsersRound, coordinatorOnly: true },
    { slug: "announcements", label: "Announcements", icon: Megaphone },
    { slug: "notifications", label: "Notifications", icon: Bell },
    { slug: "profile", label: "Profile", icon: UserRound },
  ],
  hod: [
    { slug: "", label: "Dashboard", icon: LayoutDashboard, primary: true },
    { slug: "attendance", label: "Attendance", icon: ClipboardCheck, primary: true },
    { slug: "leave", label: "Leave & proxy", icon: Plane, primary: true },
    { slug: "timetable", label: "Timetable", icon: CalendarClock, primary: true },
    { slug: "disputes", label: "Disputes & corrections", icon: ListChecks },
    { slug: "people", label: "People", icon: UsersRound },
    { slug: "reports", label: "Reports", icon: FileBarChart },
    { slug: "announcements", label: "Announcements", icon: Megaphone },
    { slug: "notifications", label: "Notifications", icon: Bell },
    { slug: "profile", label: "Profile", icon: UserRound },
  ],
  admin: [
    { slug: "", label: "Dashboard", icon: LayoutDashboard, primary: true },
    { slug: "structure", label: "Academic structure", icon: Layers, primary: true },
    { slug: "people", label: "People", icon: UsersRound, primary: true },
    { slug: "enrollment", label: "Enrollment", icon: GraduationCap, primary: true },
    { slug: "announcements", label: "Announcements", icon: Megaphone },
    { slug: "reports", label: "Reports", icon: FileBarChart },
    { slug: "settings", label: "Settings", icon: Settings2 },
    { slug: "audit", label: "Audit log", icon: ScrollText },
    { slug: "permissions", label: "Permissions", icon: ShieldCheck },
    { slug: "notifications", label: "Notifications", icon: Bell },
    { slug: "profile", label: "Profile", icon: UserCog },
  ],
};
export const ICON_FALLBACK = [FileClock, Network];

export const SLUGS: Record<Role, string[]> = {
  student: NAV.student.map((n) => n.slug),
  teacher: NAV.teacher.map((n) => n.slug),
  hod: NAV.hod.map((n) => n.slug),
  admin: NAV.admin.map((n) => n.slug),
};
