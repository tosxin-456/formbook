export const pct = (v: number): string => `${Math.round(v * 100)}%`;
export const signed = (v: number, d = 0): string => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(d)}`;

// Times are shown in UK time everywhere so server and browser always agree.
const TZ = "Europe/London";
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, ...o });
const DAY = fmt({ weekday: "short", day: "numeric", month: "short" }), LONG = fmt({ weekday: "long", day: "numeric", month: "long" }), FULL = fmt({ day: "numeric", month: "short", year: "numeric" }), TIME = fmt({ hour: "2-digit", minute: "2-digit" });

const at = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
export const day = (iso: string) => DAY.format(at(iso));
export const longDay = (iso: string) => LONG.format(at(iso));
export const fullDate = (iso: string) => FULL.format(at(iso));
export const time = (iso: string | null) => (iso ? TIME.format(at(iso)) : "TBC");
export const stamp = (iso: string | null) => (iso ? `${FULL.format(at(iso))}, ${TIME.format(at(iso))}` : "Never");
export const confidenceWord = (c: number) => (c >= 75 ? "High" : c >= 50 ? "Medium" : "Low");
export const num = (n: number) => n.toLocaleString("en-GB");
/** How a cup match was settled when ninety minutes weren't enough. */
export function endingText(ending: string | null, home: string, away: string): string | null {
  if (ending === "aet") return "after extra time";
  const p = /^pens (\d+)-(\d+)$/.exec(ending ?? "");
  return p ? `${+p[1] > +p[2] ? home : away} won ${Math.max(+p[1], +p[2])}–${Math.min(+p[1], +p[2])} on penalties` : null;
}

export function ordinal(n: number): string { const t = n % 100, s = t > 10 && t < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th"); return `${n}${s}`; }
