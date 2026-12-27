// Time-weighted Dixon-Coles team ratings, fitted per competition.
//
// home goals ~ Poisson(home * attack[h] * defence[a]),  away goals ~ Poisson(away * attack[a] * defence[h])
//
// Each rating carries a Gamma prior, so a team with few matches stays near what is typical
// (or typical for a promoted side) instead of swinging on two results.

export interface DcMatch { h: number; a: number; yh: number; ya: number; day: number }
export interface DcRating { attack: number; defence: number; /** Weighted goals behind each number: its precision. */ attackN: number; defenceN: number }
export interface DcFit { home: number; away: number; teams: Map<number, DcRating> }
export interface DcPrior { attack: number; defence: number }

const PRIOR_WEIGHT = 5;

export function fitDixonColes(matches: DcMatch[], today: number, halfLife: number, prior: (team: number) => DcPrior, warm?: DcFit): DcFit {
  const teams = new Map<number, number>();
  const ids: number[] = [];
  const at = (t: number) => {
    let i = teams.get(t);
    if (i === undefined) { i = ids.length; teams.set(t, i); ids.push(t); }
    return i;
  };
  const n = matches.length;
  const H = new Int32Array(n), A = new Int32Array(n), w = new Float64Array(n);
  let sh = 0, sa = 0, sw = 0;
  for (let i = 0; i < n; i++) {
    const m = matches[i];
    H[i] = at(m.h); A[i] = at(m.a);
    w[i] = Math.pow(0.5, (today - m.day) / halfLife);
    sh += w[i] * m.yh; sa += w[i] * m.ya; sw += w[i];
  }
  const k = ids.length;
  const pAtt = new Float64Array(k), pDef = new Float64Array(k), att = new Float64Array(k), def = new Float64Array(k);
  const attNum = new Float64Array(k), defNum = new Float64Array(k), attDen = new Float64Array(k), defDen = new Float64Array(k);
  ids.forEach((id, i) => {
    const p = prior(id), old = warm?.teams.get(id);
    pAtt[i] = p.attack; pDef[i] = p.defence;
    att[i] = old?.attack ?? p.attack; def[i] = old?.defence ?? p.defence;
  });
  for (let i = 0; i < n; i++) {
    const m = matches[i];
    attNum[H[i]] += w[i] * m.yh; defNum[A[i]] += w[i] * m.yh;
    attNum[A[i]] += w[i] * m.ya; defNum[H[i]] += w[i] * m.ya;
  }
  let home = warm?.home ?? (sw ? sh / sw : 1.5), away = warm?.away ?? (sw ? sa / sw : 1.2);

  for (let it = 0; it < (warm ? 8 : 40); it++) {
    let eh = 0, ea = 0;
    for (let i = 0; i < n; i++) { eh += w[i] * att[H[i]] * def[A[i]]; ea += w[i] * att[A[i]] * def[H[i]]; }
    if (eh > 0) home = sh / eh;
    if (ea > 0) away = sa / ea;
    attDen.fill(0);
    for (let i = 0; i < n; i++) { attDen[H[i]] += w[i] * home * def[A[i]]; attDen[A[i]] += w[i] * away * def[H[i]]; }
    for (let t = 0; t < k; t++) att[t] = (attNum[t] + PRIOR_WEIGHT * pAtt[t]) / (attDen[t] + PRIOR_WEIGHT);
    defDen.fill(0);
    for (let i = 0; i < n; i++) { defDen[A[i]] += w[i] * home * att[H[i]]; defDen[H[i]] += w[i] * away * att[A[i]]; }
    for (let t = 0; t < k; t++) def[t] = (defNum[t] + PRIOR_WEIGHT * pDef[t]) / (defDen[t] + PRIOR_WEIGHT);
  }
  const out: DcFit = { home, away, teams: new Map() };
  ids.forEach((id, i) => out.teams.set(id, { attack: att[i], defence: def[i], attackN: attNum[i] + PRIOR_WEIGHT, defenceN: defNum[i] + PRIOR_WEIGHT }));
  return out;
}

export function dcExpectation(fit: DcFit, h: number, a: number, prior: (team: number) => DcPrior) {
  const get = (t: number): DcRating => fit.teams.get(t) ?? { ...prior(t), attackN: PRIOR_WEIGHT, defenceN: PRIOR_WEIGHT };
  const H = get(h), A = get(a);
  return {
    lh: Math.min(6, Math.max(0.12, fit.home * H.attack * A.defence)),
    la: Math.min(6, Math.max(0.12, fit.away * A.attack * H.defence)),
    // Standard error of log(lambda): how firmly the ratings behind it are pinned down.
    sh: Math.sqrt(1 / H.attackN + 1 / A.defenceN),
    sa: Math.sqrt(1 / A.attackN + 1 / H.defenceN),
  };
}
