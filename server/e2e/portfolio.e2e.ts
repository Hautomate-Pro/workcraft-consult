import { id, makeChecker, startHarness } from "./harness";

(async () => {
  const { check, finish } = makeChecker();
  const h = await startHarness();
  const { U, ids, q } = h;
  const j = h.call;
  const anon = (p: string) => h.call("GET", p);
  const [M, M2, D, D2, SUB, SUB_B] = [id(63), id(67), id(60), id(61), id(64), id(65)];

  // Evidence: an approved individual submission and accepted + submitted group deliverables
  await q(`insert into project_submissions (id,project_group_id,learner_id,title,summary,url,status,reviewed_at) values ($1,$2,$3,'Own tool','built it','https://x.io/own','approved',now())`, [SUB, ids.group, U.a]);
  await q(`insert into project_submissions (id,project_group_id,learner_id,title,summary,url,status,reviewed_at) values ($1,$2,$3,'B work','b','https://x.io/b','approved',now())`, [SUB_B, ids.group, U.b]);
  await q(`insert into project_milestones (id,project_group_id,title,created_by) values ($1,$2,'M',$3),($4,$2,'M2',$3)`, [M, ids.group, U.instr, M2]);
  await q(`insert into group_deliverables (id,project_group_id,milestone_id,title,summary,url,submitted_by,status,reviewed_at) values ($1,$2,$3,'Team charter','together','https://x.io/g',$4,'accepted',now())`, [D, ids.group, M, U.a]);
  await q(`insert into group_deliverables (id,project_group_id,milestone_id,title,summary,url,submitted_by,status) values ($1,$2,$3,'Draft','wip','https://x.io/d',$4,'submitted')`, [D2, ids.group, M2, U.a]);

  // Creation and addresses
  let r = await anon("/api/portfolio/public/user-a");
  check("no portfolio yet: 404", r.status === 404, r);
  r = await j("GET", "/api/portfolio/mine", "a");
  const mineA = r.json;
  check("first visit creates a private portfolio with a name-based address", r.status === 200 && mineA.portfolio.slug === "user-a" && mineA.portfolio.visibility === "private", r.json);
  check("eligible work = approved own work + accepted group work only", mineA.work.length === 2 && mineA.work.some((w: any) => w.kind === "group" && w.title === "Team charter") && !mineA.work.some((w: any) => ["Draft", "B work"].includes(w.title)), mineA.work);
  await q(`insert into users (id,email,password_hash,full_name,role,account_state) values ($1,'twin@t.io',(select password_hash from users limit 1),'User   A','learner','active')`, [id(7)]);
  await h.signIn("twin");
  r = await j("GET", "/api/portfolio/mine", "twin");
  check("same name gets a numbered address", r.json.portfolio.slug === "user-a-2", r.json.portfolio);
  check("instructors have no portfolio", (await j("GET", "/api/portfolio/mine", "instr")).status === 403);
  check("anonymous cannot open the editor endpoint", (await anon("/api/portfolio/mine")).status === 401);

  // Private hides everything
  r = await j("PUT", `/api/portfolio/mine/entries/individual/${SUB}`, "a", { reflection: "I built this", evidenceUrl: "https://x.io/ev", isPublic: true });
  check("save individual entry", r.status === 200, r);
  r = await j("PUT", `/api/portfolio/mine/entries/group/${D}`, "a", { reflection: "Our charter", isPublic: true });
  check("save group entry", r.status === 200, r);
  check("private portfolio hidden even with public entries", (await anon("/api/portfolio/public/user-a")).status === 404);

  // Eligibility
  check("unaccepted deliverable cannot be added", (await j("PUT", `/api/portfolio/mine/entries/group/${D2}`, "a", { reflection: "x", isPublic: true })).status === 404);
  check("someone else's work cannot be added", (await j("PUT", `/api/portfolio/mine/entries/individual/${SUB_B}`, "a", { reflection: "x", isPublic: true })).status === 404);
  check("non-member cannot add a group deliverable", (await j("PUT", `/api/portfolio/mine/entries/group/${D}`, "c", { reflection: "x", isPublic: true })).status === 404);
  check("non-http evidence link rejected", (await j("PUT", `/api/portfolio/mine/entries/group/${D}`, "a", { reflection: "x", evidenceUrl: "javascript:alert(1)", isPublic: true })).status === 400);

  // Public
  r = await j("PATCH", "/api/portfolio/mine/visibility", "a", { visibility: "public" });
  check("make public", r.status === 200 && r.json.portfolio.visibility === "public", r);
  r = await anon("/api/portfolio/public/user-a");
  check("public page shows both pieces of evidence", r.status === 200 && r.json.portfolio.entries.length === 2 && r.json.portfolio.entries.some((e: any) => e.kind === "group" && e.groupName === "Team Alpha"), r.json);
  check("public data has no email, ids or share key", !/a@t\.io|learnerId|submissionId/i.test(r.text) && !r.text.includes(mineA.portfolio.shareKey), r.text.slice(0, 300));
  check("old learner-id links still resolve", (await anon(`/api/portfolio/public/${U.a}`)).status === 200);
  check("address is case-insensitive", (await anon("/api/portfolio/public/USER-A")).status === 200);
  r = await anon(`/api/learning/portfolio/${U.a}`);
  check("old unauthenticated endpoint is gone", r.status !== 200 && !r.text.includes("Own tool"), r.text.slice(0, 120));

  // Profile
  r = await j("PATCH", "/api/portfolio/mine/profile", "a", { headline: "Project manager", summary: "I deliver.", skills: ["Planning", "planning", " Risk "], tools: ["Jira"] });
  check("profile saved with duplicate skills removed", r.status === 200 && r.json.portfolio.skills.length === 2, r.json);
  check("more than 20 skills rejected", (await j("PATCH", "/api/portfolio/mine/profile", "a", { skills: Array.from({ length: 21 }, (_, i) => `s${i}`) })).status === 400);
  r = await anon("/api/portfolio/public/user-a");
  check("profile appears publicly", r.json.portfolio.headline === "Project manager" && r.json.portfolio.tools[0] === "Jira", r.json);

  // Address changes
  for (const bad of ["ab", "Bad Slug!", "-start", "a--b", "x".repeat(41)]) {
    check(`bad address "${bad.slice(0, 12)}" rejected`, (await j("PATCH", "/api/portfolio/mine/visibility", "a", { visibility: "public", slug: bad })).status === 400);
  }
  await j("GET", "/api/portfolio/mine", "b");
  check("taken address gives 409", (await j("PATCH", "/api/portfolio/mine/visibility", "a", { visibility: "public", slug: "user-b" })).status === 409);
  r = await j("PATCH", "/api/portfolio/mine/visibility", "a", { visibility: "public", slug: "ada-pm" });
  check("custom address accepted", r.status === 200 && r.json.portfolio.slug === "ada-pm", r);
  check("old address stops working", (await anon("/api/portfolio/public/user-a")).status === 404);
  check("new address works", (await anon("/api/portfolio/public/ada-pm")).status === 200);

  // Unlisted
  r = await j("PATCH", "/api/portfolio/mine/visibility", "a", { visibility: "unlisted" });
  const key1 = r.json.portfolio.shareKey;
  check("unlisted without key hidden", (await anon("/api/portfolio/public/ada-pm")).status === 404);
  check("unlisted with wrong key hidden", (await anon("/api/portfolio/public/ada-pm?key=nope")).status === 404);
  check("unlisted with key visible", (await anon(`/api/portfolio/public/ada-pm?key=${key1}`)).status === 200);
  r = await j("POST", "/api/portfolio/mine/share-key", "a");
  const key2 = r.json.portfolio.shareKey;
  check("new link key differs", key2 !== key1 && /^[a-f0-9]{24}$/.test(key2), r.json);
  check("old key revoked", (await anon(`/api/portfolio/public/ada-pm?key=${key1}`)).status === 404);
  check("new key works", (await anon(`/api/portfolio/public/ada-pm?key=${key2}`)).status === 200);

  // Unpublishing and account state
  await j("PATCH", "/api/portfolio/mine/visibility", "a", { visibility: "public" });
  await j("PUT", `/api/portfolio/mine/entries/group/${D}`, "a", { reflection: "Our charter", isPublic: false });
  r = await anon("/api/portfolio/public/ada-pm");
  check("unticking an entry removes it from the public page", r.json.portfolio.entries.length === 1 && r.json.portfolio.entries[0].kind === "individual", r.json.portfolio.entries);
  await q(`update users set account_state='suspended' where id=$1`, [U.a]);
  check("suspended learner's portfolio disappears", (await anon("/api/portfolio/public/ada-pm")).status === 404);
  await q(`update users set account_state='active' where id=$1`, [U.a]);

  // Export
  r = await j("GET", "/api/portfolio/mine/export", "a");
  const exported = JSON.parse(r.text);
  check("export has profile and evidence", r.status === 200 && exported.profile.slug === "ada-pm" && exported.evidence.length === 2 && exported.learner.fullName === "User a", r.text.slice(0, 200));

  finish(h.stop);
})().catch((error) => { console.error("TEST CRASH", error); process.exit(2); });
