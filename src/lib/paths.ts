// Addresses for pages that are built ahead of time. Each view has its own path, because a question mark in an address needs a server.
const slug = (id: string) => encodeURIComponent(id.replace("|", "~"));
/** Turns a piece of an address back into the id it stands for. */
export const unslug = (s: string) => decodeURIComponent(s).replace("~", "|");

export const bestHref = (scope: string, spot: string, by?: string | null, find?: string) =>
  `/players/best/${slug(scope)}/${spot}${by || find ? `/${by || "-"}` : ""}${find ? `/${encodeURIComponent(find)}` : ""}`;
export const reportHref = (key: string, model?: string) => `/players/report/${encodeURIComponent(key)}${model ? `/${model}` : ""}`;
export const versusHref = (home: number, away: number) => `/versus/${home}/${away}`;

/** Position and list views are ready-made. Any other mix of filters is worked out when someone asks for it. */
export function rankHref(q: Record<string, string | undefined>): string {
  const set = Object.entries(q).filter((x): x is [string, string] => !!x[1]), { in: pool = "all", list, position } = q;
  if (set.some(([k]) => !["in", "list", "position"].includes(k)) || (list && position)) return `/players/rankings/custom?${new URLSearchParams(set)}`;
  return `/players/rankings/${slug(pool)}${list || position ? `/${list || position}` : ""}`;
}
