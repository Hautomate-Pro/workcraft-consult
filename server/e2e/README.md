# e2e tests (in-memory Postgres)

Runs the real Express app and the real Drizzle migrations against PGlite, with the Neon HTTP driver pointed at a local shim.
Nothing here is part of the production build (`server/tsconfig.json` only includes `src/`).

From the `server/` folder (PowerShell):

```powershell
npm install --no-save @electric-sql/pglite
npx tsx e2e/portfolio.e2e.ts
npx tsx e2e/migrations.e2e.ts
```

Each suite prints PASS/FAIL lines and exits non-zero on failure. Ports 4601 (DB shim) and 4602 (app) must be free.

## Writing a suite
```ts
import { makeChecker, startHarness } from "./harness";
(async () => {
  const { check, finish } = makeChecker();
  const h = await startHarness();          // users: admin, instr, instr2, a, b, c; one cohort; group "Team Alpha"
  const r = await h.call("GET", "/api/x", "a");   // third argument = which signed-in user ("a", "admin", ...), omit for anonymous
  check("does the thing", r.status === 200, r);
  finish(h.stop);
})();
```
Seed extra rows with `h.q("insert into ...")`. For migrations that change existing data, copy `migrations.e2e.ts`
(run older migrations, insert legacy rows, run the new one, assert).

Notes: the database returns raw text to the Neon driver on purpose; arrays are converted to Postgres array literals in the shim.
`npm install --no-save` keeps `package.json` and the lockfile untouched; if the lockfile changes anyway, `git checkout package-lock.json`.
