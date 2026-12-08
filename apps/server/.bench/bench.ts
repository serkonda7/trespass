// Throwaway benchmark (not committed). Seeds a realistic-large DB and times hot paths.
process.env.DATABASE_PATH ??= ":memory:";
import { openDatabase } from "../src/db/client";
import * as s from "../src/db/schema";
import { rebuildSearchIndex } from "../src/search/indexer";
import { searchLocations } from "../src/search/query";
import { getDashboard } from "../src/dashboard/service";
import { listFeed } from "../src/visits/service";
import { listPhotos } from "../src/photos/service";
import { getLocation } from "../src/locations/service";
import { loadAuthCtx } from "../src/auth/users";
import { sql } from "drizzle-orm";

const N_LOC = Number(process.env.N_LOC ?? 3000);
const db = openDatabase(":memory:");
const raw = db.$client;
const uid = (i: number) => `u${i}`;
for (let i = 0; i < 6; i++)
  db.insert(s.users).values({ id: uid(i), username: `user${i}`, displayName: `User ${i}`, authEmail: `${i}@x`, role: i === 0 ? "admin" : "member" }).run();
db.insert(s.groups).values({ id: "g1", name: "crew" }).run();
db.insert(s.groupMembers).values([{ groupId: "g1", userId: "u2" }, { groupId: "g1", userId: "u3" }]).run();
for (let i = 0; i < 10; i++) db.insert(s.categories).values({ id: `c${i}`, key: `k${i}`, name: `Cat ${i}` }).run();

const words = "fabrik heilanstalt bunker kaserne kraftwerk hotel schule kirche brauerei villa sanatorium".split(" ");
const loremMd = (i: number) => `## Tag ${i}\n\nWir waren **früh** dort. Der Zugang über den *Zaun* war offen.\n\n- Treppenhaus marode\n- Dach eingestürzt\n- [Link](https://example.org/${i})\n\n${"Lorem ipsum dolor sit amet, consectetur adipiscing elit. ".repeat(20)}\n\n> Vorsicht im Keller.\n`;
raw.exec("PRAGMA foreign_keys = OFF"); raw.exec("BEGIN");
const insLoc = raw.prepare(`insert into locations (id, owner_id, name, name_sort, description, category_id, status, lat, lon, tz, visibility, friends_level, version, created_at, updated_at, country) values (?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?)`);
const insGrant = raw.prepare(`insert into location_grants (location_id, principal_kind, principal_id, level) values (?,?,?,?)`);
const insVisit = raw.prepare(`insert into visits (id, location_id, author_id, visited_on, journal_md, created_at, updated_at) values (?,?,?,?,?,?,?)`);
const insPeople = raw.prepare(`insert into visit_people (id, visit_id, user_id, name) values (?,?,?,?)`);
const insPhoto = raw.prepare(`insert into photos (id, sha256, uploader_id, location_id, visit_id, mime, bytes, status, created_at, suggested_location_id) values (?,?,?,?,?,?,?,?,?,?)`);
let v = 0, p = 0;
const now = Date.now();
for (let i = 0; i < N_LOC; i++) {
  const owner = uid(1 + (i % 5));
  const name = `${words[i % words.length]} ${words[(i * 7) % words.length]} ${i}`;
  insLoc.run(`l${String(i).padStart(6, "0")}`, owner, name, name, `Beschreibung ${name} mit Geschichte`, `c${i % 10}`, i % 7 === 0 ? "sealed" : "idea", 47 + (i % 850) / 100, 5 + (i % 1050) / 100, "Europe/Berlin", i % 3 === 0 ? "private" : "friends", "view", now, now, "DE");
  if (i % 4 === 0) insGrant.run(`l${String(i).padStart(6, "0")}`, "user", "u2", "edit");
  if (i % 5 === 0) insGrant.run(`l${String(i).padStart(6, "0")}`, "group", "g1", "contribute");
  for (let k = 0; k < 3; k++) {
    const vid = `v${String(v++).padStart(7, "0")}`;
    insVisit.run(vid, `l${String(i).padStart(6, "0")}`, owner, `2026-${String(1 + (v % 12)).padStart(2, "0")}-10`, loremMd(v), now - v * 1000, now);
    insPeople.run(`vp${v}`, vid, "u2", null);
    for (let q = 0; q < 2; q++) insPhoto.run(`p${String(p++).padStart(8, "0")}`, `sha${p}`, owner, `l${String(i).padStart(6, "0")}`, vid, "image/jpeg", 1000, "ready", now - p, p % 10 === 0 ? `l${String((i + 1) % N_LOC).padStart(6, "0")}` : null);
  }
}
raw.exec("COMMIT"); raw.exec("PRAGMA foreign_keys = ON");
rebuildSearchIndex(db);
raw.exec("ANALYZE");

function bench(label: string, fn: () => unknown, iters = 20) {
  fn();
  const t0 = performance.now();
  for (let i = 0; i < iters; i++) fn();
  const ms = (performance.now() - t0) / iters;
  console.log(`${label.padEnd(48)} ${ms.toFixed(2).padStart(9)} ms`);
  return ms;
}
const admin = loadAuthCtx(db, "u0")!;
const member = loadAuthCtx(db, "u2")!; // grants + group
console.log(`locations=${N_LOC} visits=${v} photos=${p}`);
for (const [name, ctx] of [["member", member], ["admin", admin]] as const) {
  bench(`[${name}] map list (limit 2000, no bbox)`, () => searchLocations(db, ctx, { limit: 2000 }), 5);
  bench(`[${name}] map list bbox`, () => searchLocations(db, ctx, { limit: 2000, bbox: { minLat: 50, maxLat: 52, minLon: 8, maxLon: 11 } }), 5);
  bench(`[${name}] search q=fabrik (limit 50)`, () => searchLocations(db, ctx, { q: "fabrik", limit: 50 }));
  bench(`[${name}] status filter visited`, () => searchLocations(db, ctx, { status: ["visited"], limit: 50 }));
  bench(`[${name}] dashboard`, () => getDashboard(db, ctx), 5);
  bench(`[${name}] journal feed (20)`, () => listFeed(db, ctx, { limit: 20 }));
  bench(`[${name}] location photos`, () => listPhotos(db, ctx, { locationId: "l000020" }));
  bench(`[${name}] location detail`, () => getLocation(db, ctx, "l000020"));
}
if (process.env.PLAN) {
  for (const r of raw.query(String(process.env.PLAN)).all()) console.log(r);
}
import { yearReview } from "../src/visits/service";
import { listTrips } from "../src/trips/service";
import { effectiveStatusExpr } from "../src/locations/status";
import { visibleLocationsWhere } from "../src/authz/predicates";
import { renderJournalMarkdown, journalExcerpt } from "../src/markdown";
import { count } from "drizzle-orm";
console.log("--- breakdown (member) ---");
bench("statusCounts group by effective status", () => db.select({ st: effectiveStatusExpr(), n: count() }).from(s.locations).where(visibleLocationsWhere(member)).groupBy(effectiveStatusExpr()).all(), 5);
bench("yearReview", () => yearReview(db, member, { year: 2026 }), 5);
bench("listFeed(5)", () => listFeed(db, member, { limit: 5 }), 5);
bench("listTrips", () => listTrips(db, member, { open: true }), 5);
const md = raw.query("select journal_md from visits limit 1").get() as { journal_md: string };
bench("renderJournalMarkdown x20", () => { for (let i = 0; i < 20; i++) renderJournalMarkdown(md.journal_md); });
bench("journalExcerpt x20", () => { for (let i = 0; i < 20; i++) journalExcerpt(md.journal_md); });
const q = db.select({ st: effectiveStatusExpr(), n: count() }).from(s.locations).where(visibleLocationsWhere(member)).groupBy(effectiveStatusExpr()).toSQL();
console.log(q.sql);
for (const r of raw.query(`explain query plan ${q.sql}`).all(...q.params as never[])) console.log(r);
const y = db.select({ id: s.visits.id }).from(s.visits).toSQL();
console.log("--- with index visits(created_at, id) ---");
raw.exec("create index visits_created_idx on visits(created_at, id)"); raw.exec("ANALYZE");
bench("listFeed(5)", () => listFeed(db, member, { limit: 5 }), 5);
bench("listFeed(20)", () => listFeed(db, member, { limit: 20 }), 5);
bench("[admin] listFeed(20)", () => listFeed(db, admin, { limit: 20 }), 5);
bench("dashboard", () => getDashboard(db, member), 5);
