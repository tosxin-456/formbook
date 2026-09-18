// Dixon-Coles adjusted bivariate Poisson model.
//
// Two independent Poisson processes (home goals ~ Poisson(lambda), away
// goals ~ Poisson(mu)) already explain most of a football scoreline, but
// they slightly overrate 0-0 / 1-1 draws and underrate 1-0 / 0-1 relative
// to what actually happens. Dixon & Coles (1997) fix this with a small
// correction, tau, applied only to the four low-scoring cells.

const MAX_GOALS = 8;
const RHO = -0.1; // standard low-score correlation coefficient from the literature

function factorial(n: number): number {
  let result = 1;
  for (let i = 2; i <= n; i++) result *= i;
  return result;
}

function poissonPmf(k: number, lambda: number): number {
  if (lambda <= 0) return k === 0 ? 1 : 0;
  return (Math.exp(-lambda) * lambda ** k) / factorial(k);
}

function tau(x: number, y: number, lambda: number, mu: number, rho: number): number {
  if (x === 0 && y === 0) return 1 - lambda * mu * rho;
  if (x === 0 && y === 1) return 1 + lambda * rho;
  if (x === 1 && y === 0) return 1 + mu * rho;
  if (x === 1 && y === 1) return 1 - rho;
  return 1;
}

export interface ScorelineProb {
  home: number;
  away: number;
  prob: number;
}

export interface MatchPrediction {
  lambdaHome: number;
  lambdaAway: number;
  homeWin: number;
  draw: number;
  awayWin: number;
  over25: number;
  under25: number;
  btts: number;
  mostLikelyScore: ScorelineProb;
  topScorelines: ScorelineProb[];
  matrix: number[][]; // matrix[home][away]
}

export function predictMatch(lambdaHome: number, lambdaAway: number): MatchPrediction {
  const matrix: number[][] = [];
  let total = 0;

  for (let h = 0; h <= MAX_GOALS; h++) {
    matrix[h] = [];
    for (let a = 0; a <= MAX_GOALS; a++) {
      const base = poissonPmf(h, lambdaHome) * poissonPmf(a, lambdaAway);
      const adjusted = base * tau(h, a, lambdaHome, lambdaAway, RHO);
      matrix[h][a] = Math.max(adjusted, 0);
      total += matrix[h][a];
    }
  }

  // Renormalize so probabilities sum to 1 despite truncation at MAX_GOALS.
  for (let h = 0; h <= MAX_GOALS; h++) {
    for (let a = 0; a <= MAX_GOALS; a++) {
      matrix[h][a] /= total;
    }
  }

  let homeWin = 0;
  let draw = 0;
  let awayWin = 0;
  let over25 = 0;
  let btts = 0;
  const scorelines: ScorelineProb[] = [];

  for (let h = 0; h <= MAX_GOALS; h++) {
    for (let a = 0; a <= MAX_GOALS; a++) {
      const p = matrix[h][a];
      if (h > a) homeWin += p;
      else if (h === a) draw += p;
      else awayWin += p;

      if (h + a > 2) over25 += p;
      if (h >= 1 && a >= 1) btts += p;

      scorelines.push({ home: h, away: a, prob: p });
    }
  }

  scorelines.sort((x, y) => y.prob - x.prob);

  return {
    lambdaHome,
    lambdaAway,
    homeWin,
    draw,
    awayWin,
    over25,
    under25: 1 - over25,
    btts,
    mostLikelyScore: scorelines[0],
    topScorelines: scorelines.slice(0, 3),
    matrix,
  };
}

/** P(a team fails to score against this opponent) — used for clean-sheet odds. */
export function cleanSheetProbability(lambdaAgainst: number): number {
  return poissonPmf(0, lambdaAgainst);
}
