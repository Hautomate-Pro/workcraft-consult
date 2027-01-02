/**
 * Test harness: runs the real Express app against an in-memory Postgres (PGlite), using the real
 * Drizzle migrations. The Neon HTTP driver is pointed at a tiny local server that forwards SQL to PGlite.
 *
 * Run a suite from the server/ folder:
 *   npm install --no-save @electric-sql/pglite
 *   npx tsx e2e/portfolio.e2e.ts
 *
 * Not part of the production build (server/tsconfig.json only includes src/).
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

export const PASSWORD = "Passw0rd!Passw0rd";
export const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const MIGRATIONS = path.join(__dirname, "..", "drizzle");

// The app reads env at import time, so set it before the app is imported.
process.env.DATABASE_URL = "postgres://u:p@localhost/db";
process.env.JWT_SECRET = "x".repeat(40);
process.env.CLIENT_ORIGIN = "http://localhost:5173";

/** Return raw text for common types so the Neon driver parses them exactly as it does against real Neon. */
export function newDb() {
  const parsers: Record<number, (v: string) => string> = {};
  for (const oid of [16, 18, 19, 20, 21, 23, 25, 26, 114, 700, 701, 1009, 1015, 1043, 1082, 1114, 1184, 1700, 2950, 3802]) {
    parsers[oid] = (v) => v;
  }
  return new PGlite({ parsers: parsers as never });
}

export const migrationFiles = () => fs.readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();

export async function runMigration(pg: PGlite, file: string) {
  for (const statement of fs.readFileSync(path.join(MIGRATIONS, file), "utf8").split("--> statement-breakpoint")) {
    if (statement.trim()) await pg.exec(statement);
  }
}

/** Small assertion helper. Call finish() at the end; it sets the exit code. */
export function makeChecker() {
  let failures = 0;
  let passed = 0;
  return {
    check(name: string, ok: boolean, extra?: unknown) {
      console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  -> " + JSON.stringify(extra)?.slice(0, 400)}`);
      if (ok) passed += 1;
      else failures += 1;
    },
    finish(cleanup: () => void = () => {}) {
      console.log(failures === 0 ? `\nALL PASSED (${passed})` : `\n${failures} FAILED, ${passed} passed`);
      cleanup();
      process.exit(failures ? 1 : 0);
    },
  };
}

export type Call = { status: number; json: any; text: string; cookie: string };

/**
 * Boots everything: migrated database, Neon shim, the Express app, and six signed-in users.
 * Seeds one course, one active cohort, one project group ("Team Alpha") with learners a and b and
 * instructor `instr` (supervisor). Users: admin, instr, instr2, a, b, c (c and instr2 belong to no group).
 */
export async function startHarness() {
  const pg = newDb();
  const shim = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", async () => {
      try {
        const { query, params } = JSON.parse(body);
        const result = await pg.query(query, params ?? [], { rowMode: "array" });
        // PGlite may hand back JS arrays for array columns; the driver expects Postgres array text.
        const literal = (v: unknown) =>
          Array.isArray(v) ? "{" + v.map((x) => `"${String(x).replace(/(["\\])/g, "\\$1")}"`).join(",") + "}" : v;
        res.setHeader("content-type", "application/json");
        res.end(
          JSON.stringify({
            command: "SELECT",
            rowCount: result.affectedRows ?? result.rows.length,
            rows: (result.rows as unknown[][]).map((row) => row.map(literal)),
            fields: result.fields.map((f) => ({ name: f.name, dataTypeID: f.dataTypeID, tableID: 0, columnID: 0, dataTypeSize: -1, dataTypeModifier: -1, format: "text" })),
            rowAsArray: true,
          })
        );
      } catch (error) {
        res.statusCode = 400;
        res.end(JSON.stringify({ message: String((error as Error).message), code: "XX000" }));
      }
    });
  });
  await new Promise<void>((resolve) => shim.listen(4601, resolve));

  // Must be the same CommonJS module instance the app uses, so require() it rather than import().
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { neonConfig } = require("@neondatabase/serverless");
  neonConfig.fetchEndpoint = () => "http://127.0.0.1:4601/sql";

  for (const file of migrationFiles()) await runMigration(pg, file);

  const { hash } = await import("bcryptjs");
  const passwordHash = await hash(PASSWORD, 4);
  const U = { admin: id(1), instr: id(2), instr2: id(3), a: id(4), b: id(5), c: id(6) };
  for (const [key, userId] of Object.entries(U)) {
    const role = key === "admin" ? "admin" : key.startsWith("instr") ? "instructor" : "learner";
    await pg.query(
      `insert into users (id,email,password_hash,full_name,role,account_state) values ($1,$2,$3,$4,$5,'active')`,
      [userId, `${key}@t.io`, passwordHash, `User ${key}`, role]
    );
  }
  const course = id(10), cohort = id(11), group = id(12);
  await pg.exec(`insert into courses (id,title,slug,status) values ('${course}','PMP','pmp','active')`);
  await pg.exec(`insert into cohorts (id,course_id,name,start_date,end_date,status) values ('${cohort}','${course}','Cohort 1',now(),now() + interval '30 days','active')`);
  await pg.exec(`insert into project_groups (id,cohort_id,name) values ('${group}','${cohort}','Team Alpha')`);
  for (const [user, role] of [[U.a, "learner"], [U.b, "learner"], [U.instr, "supervisor"]] as const) {
    await pg.query(`insert into memberships (user_id,cohort_id,project_group_id,role) values ($1,$2,$3,$4)`, [user, cohort, group, role]);
  }

  const { default: app } = await import("../src/app");
  const server = http.createServer(app).listen(4602);
  const cookies: Record<string, string> = {};

  /** call("PATCH", "/api/x", "admin", body). Pass no user key to call anonymously. */
  async function call(method: string, url: string, user?: string, body?: unknown): Promise<Call> {
    const response = await fetch(`http://127.0.0.1:4602${url}`, {
      method,
      headers: { "Content-Type": "application/json", ...(user ? { Cookie: cookies[user] } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: response.status, json, text, cookie: (response.headers.get("set-cookie") ?? "").split(";")[0] };
  }

  async function signIn(key: string, email = `${key}@t.io`) {
    const result = await call("POST", "/api/auth/login", undefined, { email, password: PASSWORD });
    cookies[key] = result.cookie;
    return result;
  }
  for (const key of Object.keys(U)) await signIn(key);

  const q = async (sql: string, params: unknown[] = []) => (await pg.query(sql, params)).rows as any[];
  const stop = () => { server.close(); shim.close(); };
  return { pg, q, call, signIn, cookies, U, ids: { course, cohort, group }, stop };
}
