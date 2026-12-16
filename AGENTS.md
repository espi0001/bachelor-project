<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Agent guidance for this repo

Detailed rules live in skills under `.claude/skills/`. Read the relevant one **before** writing code.
They are the source of truth, not this file.

| Skill                  | Read it when                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------------ |
| `project-conventions`  | Any code change. Language, file headers, layout, naming, TypeScript, Clerk, database, styling, a11y. |
| `ticket-handler`       | Building a BA ticket end to end (`/ticket-handler BA-123`).                                      |
| `jira-ticket-tjek`     | Code work needs a ticket, a ticket or feature must be split into tickets, or BA tickets need checking. |
| `kode-review`          | Reviewing a branch or PR against `project-conventions` and the BA ticket's acceptance criteria.  |
| `pr-desc`              | Writing the pull request description for the current branch (`/pr-desc`).                        |
| `overvejelse-til-rapport` | A real choice is made or compared (technology, architecture, method). Logs it for the report. |

Cursor gets a short version of `project-conventions` via `.cursor/rules/project-conventions.mdc`.

Usual order for a feature: `jira-ticket-tjek` (split if needed) → `ticket-handler` → `kode-review` → `pr-desc`.

`jira-ticket-tjek`, `kode-review` and `overvejelse-til-rapport` also live in the Claude project "Bachelor project". If you change one, change the other copy too.

## Words

`GLOSSARY.md` is the one place for domain terms. Use its English names in code and UI, and its Danish words in Jira and the report. A new term goes in `GLOSSARY.md` in the same PR.

## Non-obvious constraints

These are the rules that are expensive to get wrong. The full reasons are in `project-conventions`.

- **Customer data is separated only by `auth_org_id`.** Every query on customer data has
  `WHERE auth_org_id = ${orgId}`. `orgId` comes from `await auth()` on the server in pages and
  server actions, or from a webhook's payload after its signature is verified (webhooks have no
  session). Never from the browser, a URL or a form. Forgetting the filter lets one customer see
  another customer's data.
- **`cacheComponents` is on.** Per-request data (Clerk, database, Instant) and hooks like
  `usePathname` must render inside `<Suspense>`. `npm run dev` does not catch a missing boundary;
  `npm run build` does, so run it before saying you are done.
- **Supabase is only Postgres and migrations.** No `supabase-js`, Supabase Auth, Storage or
  Realtime. All SQL goes through `sql` from `@/lib/db` as a tagged template. Schema changes are a
  new file in `supabase/migrations/`; never edit an applied one, and never run
  `supabase db push` (it is the real database).
- **The middleware file is `src/proxy.ts`** (Next 16 renamed `middleware.ts`). Every page is
  protected there; a new public route or webhook goes in `isPublicRoute` with a comment saying why.
- **Secrets stay on the server.** Never prefix a secret with `NEXT_PUBLIC_`. The app stores no
  customer secrets: Instant holds the shop connection.
- **The user owns git.** Do not create branches, commit, push or open PRs. Suggest a branch name
  or PR text instead.
- **Vitest runs the unit tests** (`npm test`). Do not add tests unless asked.
- **`npm run test:integration` tests the `auth_org_id` separation** against the local Supabase database, and refuses
 any other host. It also runs on PRs against a Postgres the job starts.
- **`npm run e2e` runs the Playwright smoke test** locally only: it needs the Clerk test user and live Instant, so it is not on PR CI.

## `.agent-notes/` (local, ignored)

Gitignored scratch for what an agent produces while working: verification tables from
`ticket-handler`, plans, notes. Write there freely and do not ask whether to commit it. Nothing
committed may reference it, because a teammate's checkout will not have it. Anything worth keeping
moves to the report, `README.md` or a skill.
