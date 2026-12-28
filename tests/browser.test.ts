// What the ready-made pages rely on: addresses that need no server, and searches that run in the visitor's browser.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bestHref, rankHref, reportHref, unslug, versusHref } from "../src/lib/paths.ts";
import { fileFor, matchPlayers, type Findable } from "../src/lib/platform/scoring/match.ts";
import { answerTeams, type TeamEntry } from "../src/lib/platform/teamMatch.ts";

test("an address leads back to the list it was made from", () => {
  const [, , , scope, spot] = bestHref("now|ITA1", "CM").split("/");
  assert.equal(unslug(scope), "now|ITA1");
  assert.equal(spot, "CM");
  assert.equal(bestHref("overall", "GK", "saveShare"), "/players/best/overall/GK/saveShare");
  assert.equal(versusHref(3, 9), "/versus/3/9");
  assert.equal(reportHref("7~wc~2022", "ST"), "/players/report/7~wc~2022/ST");
});

test("only one plain choice gets a ready-made rankings page", () => {
  assert.equal(rankHref({}), "/players/rankings/all");
  assert.equal(rankHref({ in: "SB-WC|2022", position: "ST" }), "/players/rankings/SB-WC~2022/ST");
  assert.equal(rankHref({ in: "all", list: "passing", club: undefined }), "/players/rankings/all/passing");
  assert.equal(rankHref({ position: "ST", club: "Arsenal" }), "/players/rankings/custom?position=ST&club=Arsenal");
});

const person = (id: string, name: string, words: string) => ({ id, name, words, lines: [], places: [], club: null }) as unknown as Findable;
test("players are found by the start of any name, and exact names come first", () => {
  const people = [person("1", "Pedrinho", "pedrinho"), person("2", "Pedri", "pedri | pedro gonzalez lopez"), person("3", "Ferran Torres", "ferran torres")];
  assert.deepEqual(matchPlayers(people, "pedri").players.map((p) => p.id), ["2", "1"]);
  assert.deepEqual(matchPlayers(people, "gonz ped").players.map((p) => p.id), ["2"]);
  assert.equal(matchPlayers(people, "zzz").total, 0);
  assert.ok(!("words" in matchPlayers(people, "pedri").players[0]));
});

test("the file picked for a search holds every player it could match", () => {
  assert.equal(fileFor("De Bruyne"), "br");
  assert.equal(fileFor("Ødegaard"), "od");
  assert.equal(fileFor("k"), null);
});

const club = (id: number, name: string, weight = 0): TeamEntry => ({ id, name, country: "X", crest: null, names: [name.toLowerCase()], weight });
test("the browser turns a search into clubs or pairings", () => {
  const list = [club(1, "Arsenal", 2), club(2, "Arsenal Tula", -1), club(3, "Barcelona", 2)];
  assert.deepEqual(answerTeams(list, "arsenal").teams.map((t) => t.id), [1, 2]);
  const { pairs, teams } = answerTeams(list, "arsenal v barcelona");
  assert.deepEqual([pairs[0].home.id, pairs[0].away.id, teams.length], [1, 3, 0]);
});
