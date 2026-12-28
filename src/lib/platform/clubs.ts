// Some clubs are stored twice because the main source changed how it spells them. Every page that looks at a
// club's whole history has to read both, or half the matches go missing.
import type { Db } from "./db.ts";

/** Country, earlier spelling, spelling in use now. Only pairs that are certainly one club. */
const RENAMED: [string, string, string][] = [
  ["Germany", "M'Gladbach", "M'gladbach"], ["Germany", "RW Essen", "Essen"], ["Germany", "Dusseldorf", "Fortuna Dusseldorf"], ["Germany", "FSV Frankfurt", "Frankfurt FSV"],
  ["Netherlands", "Sparta", "Sparta Rotterdam"], ["Netherlands", "Roda JC", "Roda"], ["Portugal", "Desp. Chaves", "Chaves"], ["Portugal", "Campomaior", "Campomaiorense"], ["Turkey", "Antalya", "Antalyaspor"],
  ["Greece", "Levadiakos", "Levadeiakos"], ["Greece", "Veroia", "Veria"], ["Greece", "Proodeytiki", "Proodeftiki"], ["Greece", "Eth Asteras", "Ethnikos Asteras"], ["Greece", "Yiannina", "Giannina"], ["Greece", "Doxa", "Doxa Dramas"], ["Greece", "OFI", "OFI Crete"],
  ["Spain", "Lerida", "Lleida"], ["Spain", "Leonesa", "Cultural Leonesa"], ["Spain", "Orense", "Ourense"], ["Spain", "Villareal", "Villarreal"], ["England", "Boston", "Boston Utd"], ["France", "Red Star 93", "Red Star"],
  ["Scotland", "Raith", "Raith Rvs"], ["Poland", "Ruch", "Ruch Chorzow"], ["Poland", "Gornik Z.", "Gornik Zabrze"], ["Russia", "T. Moscow", "Torpedo Moscow"], ["Sweden", "Osters", "Oster"], ["Norway", "Ham-Kam", "HamKam"],
  ["Romania", "Din. Bucuresti", "Dinamo Bucuresti"], ["Romania", "U Craiova", "U Craiova 1948"], ["China", "Shandong Luneng", "Shandong Taishan"], ["China", "Shanghai SIPG", "Shanghai Port"], ["China", "Guangzhou R&F", "Guangzhou City"], ["China", "Guangzhou Evergrande", "Guangzhou FC"],
];

/** Stored id of an earlier spelling to the id in use now. */
export function renamed(db: Db): Map<number, number> {
  const find = db.prepare("SELECT id FROM teams WHERE country = ? AND name = ?"), out = new Map<number, number>();
  for (const [country, old, now] of RENAMED) {
    const a = find.get(country, old) as { id: number } | undefined, b = find.get(country, now) as { id: number } | undefined;
    if (a && b) out.set(a.id, b.id);
  }
  return out;
}
