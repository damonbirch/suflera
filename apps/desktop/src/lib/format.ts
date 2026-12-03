import type { Meeting, Speaker } from "./types";

/** 754 -> "12:34", 3725 -> "1:02:05". */
export function formatElapsed(totalSecs: number): string {
  const s = Math.max(0, Math.floor(totalSecs));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(sec).padStart(2, "0")}`;
}

/** Czas trwania spotkania słownie: "42 min", "1 h 5 min", "< 1 min". */
export function formatDuration(totalSecs: number): string {
  const minutes = Math.round(totalSecs / 60);
  if (minutes < 1) return "< 1 min";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
}

export function speakerLabel(speaker: Speaker): string {
  return speaker === "me" ? "Ja" : "Klient";
}

export function ownerLabel(owner: string): string {
  if (owner === "me") return "Ty";
  if (owner === "client") return "Klient";
  return owner;
}

/** Grupuje spotkania po dniu: "Dzisiaj", "Wczoraj" albo data. Zachowuje kolejność. */
export function groupByDay(meetings: Meeting[], now = new Date()): { label: string; items: Meeting[] }[] {
  const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const today = dayKey(now);
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  const yesterday = dayKey(y);

  const groups: { label: string; items: Meeting[] }[] = [];
  for (const m of meetings) {
    const d = new Date(m.createdAt);
    const key = dayKey(d);
    const label =
      key === today
        ? "Dzisiaj"
        : key === yesterday
          ? "Wczoraj"
          : d.toLocaleDateString("pl-PL", { day: "numeric", month: "long" });
    const last = groups.at(-1);
    if (last && last.label === label) last.items.push(m);
    else groups.push({ label, items: [m] });
  }
  return groups;
}

/** Link mailto: z tematem i treścią. Odbiorcę użytkownik wpisuje sam. */
export function mailtoLink(to: string, subject: string, body: string): string {
  const params = new URLSearchParams({ subject, body });
  // URLSearchParams koduje spacje jako "+", a programy pocztowe oczekują "%20".
  return `mailto:${encodeURIComponent(to)}?${params.toString().replace(/\+/g, "%20")}`;
}
