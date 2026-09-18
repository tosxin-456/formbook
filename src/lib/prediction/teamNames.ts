// Bridges two naming schemes for the same clubs: the official FPL API
// ("Spurs", "Man Utd", "Nott'm Forest") and football-data.co.uk's historical
// archive ("Tottenham", "Man United", "Nott'm Forest"). Rather than hard-code
// a lookup table that would silently go stale if either source renames a
// club, names are normalized and matched by similarity, with a small alias
// table only for the handful of clubs whose short names diverge completely.

const ALIASES: Record<string, string> = {
  spurs: "tottenham",
  tottenhamhotspur: "tottenham",
  manutd: "manunited",
  manchesterunited: "manunited",
  manchestercity: "mancity",
  newcastleunited: "newcastle",
  wolverhamptonwanderers: "wolves",
  leedsunited: "leeds",
  leicestercity: "leicester",
  norwichcity: "norwich",
  swanseacity: "swansea",
  stokecity: "stoke",
  hullcity: "hull",
  cardiffcity: "cardiff",
  huddersfieldtown: "huddersfield",
  westbromwichalbion: "westbrom",
  brightonhovealbion: "brighton",
  sheffieldunited: "sheffieldunited",
  westhamunited: "westham",
  nottinghamforest: "nottmforest",
  nottmforest: "nottmforest",
  ipswichtown: "ipswich",
  coventrycity: "coventry",
  afcbournemouth: "bournemouth",
  brentfordfc: "brentford",
};

export function normalizeTeamName(raw: string): string {
  const stripped = raw
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]/g, "");
  return ALIASES[stripped] ?? stripped;
}

/** Best-match a historical/free-text team name against a known team list. */
export function matchTeamName(raw: string, candidates: string[]): string | null {
  const target = normalizeTeamName(raw);
  let best: string | null = null;
  let bestScore = Infinity;

  for (const candidate of candidates) {
    const norm = normalizeTeamName(candidate);
    if (norm === target) return candidate;

    const score = levenshtein(norm, target);
    const maxLen = Math.max(norm.length, target.length);
    const relative = score / maxLen;

    if (relative < 0.34 && score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[] = new Array(n + 1);
  for (let j = 0; j <= n; j++) dp[j] = j;

  for (let i = 1; i <= m; i++) {
    let prevDiag = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      dp[j] =
        a[i - 1] === b[j - 1]
          ? prevDiag
          : 1 + Math.min(prevDiag, dp[j], dp[j - 1]);
      prevDiag = temp;
    }
  }
  return dp[n];
}
