/**
 * Migration test pattern: run everything except the newest migration, insert legacy data, run the newest one,
 * then assert. This one covers 0022 (portfolio backfill). Copy it when a migration rewrites existing data.
 */
import { id, makeChecker, migrationFiles, newDb, runMigration } from "./harness";

(async () => {
  const { check, finish } = makeChecker();
  const pg = newDb();
  const files = migrationFiles();
  const target = files.find((f) => f.startsWith("0022_"));
  if (!target) throw new Error("0022 migration not found");
  for (const file of files.filter((f) => f < target)) await runMigration(pg, file);

  const user = (n: number, name: string, createdAt: string) =>
    pg.query(`insert into users (id,email,password_hash,full_name,role,account_state,created_at) values ($1,$2,'x',$3,'learner','active',$4)`, [id(n), `u${n}@t.io`, name, createdAt]);
  await user(1, "Ada Lovelace", "2026-01-01");
  await user(2, "Ada  Lovelace", "2026-01-02");
  await user(3, "José Álvarez", "2026-01-03");
  await user(4, "!!!", "2026-01-04");
  await user(5, "Private Pat", "2026-01-05");
  for (const [n, learner] of [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5]] as const) {
    await pg.query(`insert into project_submissions (id,project_group_id,learner_id,title,summary,url,status) values ($1,$2,$3,'T','S','https://x.io','approved')`, [id(100 + n), id(900), id(learner)]);
    await pg.query(`insert into portfolio_entries (submission_id,learner_id,reflection,is_public) values ($1,$2,'r',$3)`, [id(100 + n), id(learner), n !== 5]);
  }
  for (const file of files.filter((f) => f >= target)) await runMigration(pg, file);

  const rows = (await pg.query(`select learner_id, slug, visibility, length(share_key) as keylen from portfolios order by slug`)).rows as any[];
  const slugOf = (n: number) => rows.find((r) => r.learner_id === id(n))?.slug;
  check("learners who shared work get a public portfolio", rows.length === 4 && rows.every((r) => r.visibility === "public"), rows);
  check("learner who shared nothing gets none", slugOf(5) === undefined, rows);
  check("addresses are name-based, same name numbered, unusable name falls back", slugOf(1) === "ada-lovelace" && slugOf(2) === "ada-lovelace-2" && slugOf(4) === "learner", rows);
  check("share keys generated and addresses unique", rows.every((r) => Number(r.keylen) === 24) && new Set(rows.map((r) => r.slug)).size === rows.length, rows);
  const kept = (await pg.query(`select count(*)::int as n from portfolio_entries where submission_id is not null`)).rows as any[];
  check("existing entries kept their submission link", Number(kept[0].n) === 5, kept);

  let both = false, neither = false, dup = false;
  try { await pg.query(`insert into portfolio_entries (submission_id,deliverable_id,learner_id,reflection) values ($1,$2,$3,'r')`, [id(150), id(151), id(1)]); } catch { both = true; }
  try { await pg.query(`insert into portfolio_entries (learner_id,reflection) values ($1,'r')`, [id(1)]); } catch { neither = true; }
  check("an entry needs exactly one source (database rule)", both && neither, { both, neither });
  await pg.query(`insert into portfolio_entries (deliverable_id,learner_id,reflection) values ($1,$2,'r')`, [id(160), id(1)]);
  try { await pg.query(`insert into portfolio_entries (deliverable_id,learner_id,reflection) values ($1,$2,'again')`, [id(160), id(1)]); } catch { dup = true; }
  await pg.query(`insert into portfolio_entries (deliverable_id,learner_id,reflection) values ($1,$2,'teammate')`, [id(160), id(2)]);
  check("same learner cannot add a group deliverable twice; teammates can", dup);

  finish();
})().catch((error) => { console.error("TEST CRASH", error); process.exit(2); });
