import type { AttStatus } from "../api/types";

const TZ = "Asia/Kolkata"; // attendance days follow Indian time, same as the server
export const todayIST = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
export const monthIST = () => todayIST().slice(0, 7);
/** "09:30" in Indian time, or "" when there is no time. */
export const hhmm = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ }) : "");
export const daysIn = (month: string) => new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();

export const STATUSES: { key: AttStatus; label: string; letter: string; tone: "ok" | "warn" | "bad" | "muted" }[] = [
  { key: "present", label: "Present", letter: "P", tone: "ok" },
  { key: "half_day", label: "Half day", letter: "H", tone: "warn" },
  { key: "absent", label: "Absent", letter: "A", tone: "bad" },
  { key: "leave", label: "Leave", letter: "L", tone: "muted" },
];
export const statusInfo = (s: AttStatus) => STATUSES.find((x) => x.key === s)!;
