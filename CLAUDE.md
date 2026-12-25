# CLAUDE.md — companion-avatar

> Public repository: [companionintelligence/Companion-Avatar](https://github.com/companionintelligence/Companion-Avatar), licensed under the PolyForm Noncommercial License 1.0.0.

## Platform role

**companion-avatar** sits in the **Client** layer of the Companion Intelligence platform.

Architecture: `CI-Engineering/architecture/architecture.md`
Roadmap: `CI-Engineering/architecture/roadmap.md`
Issues: <https://github.com/companionintelligence/CI-Engineering/issues>

## What this repo does

WebXR spatial companion — immersive XR interface for CI-Server with spatial audio and gesture interaction.

## Stack

- Three.js / WebXR / React Three Fiber
- TypeScript / JavaScript
- pnpm workspaces (`apps/*`, `packages/*`)

## Key commands

```bash
# Install dependencies
pnpm install

# Start development server (web SPA on :5173)
pnpm dev:web

# Start the backend proxy / BFF on :8787 (Vite proxies /api to it)
pnpm dev:proxy

# Lint, unit/component tests, production build
pnpm lint
pnpm test
pnpm --filter @ci-avatar/web build

# Every Storybook story as a test in headless Chromium, axe at error (TESTING.md)
pnpm test:stories

# The registry check: the stories typecheck, a planted axe bug must fail, then every story passes
pnpm check:stories
```

`pnpm test` runs Vitest across ten projects (see `vitest.config.ts`); Playwright e2e is
separate (`pnpm test:e2e`). `predev`/`prebuild` run `scripts/pack-assets.mjs`, which packs
the shared media from `/assets` into `apps/*/public` — those copies are gitignored.

## Package manager

**pnpm** (pinned by `package.json#packageManager`) — use exclusively; do not mix with
npm/yarn/bun. `pnpm-workspace.yaml` defines the workspace, and `pnpm-lock.yaml` is the
committed lockfile.

## Claude Code on the web

`.claude/hooks/session-start.sh` is a SessionStart hook that prepares a cloud container:
it installs workspace dependencies and packs the shared assets, so `pnpm lint`, `pnpm test`
and the web build work from the first turn. It is a no-op outside a remote session
(`CLAUDE_CODE_REMOTE`). Chromium is preinstalled in the cloud image, so the hook tells
Playwright not to re-download browsers.

## Deployment

- **Static SPA** → Cloudflare Pages, project `avatars`, at <https://opencompanion.org> (the main
  address) and at the older <https://avatar.ci.computer>, which serves the same build.
  These origins serve files only: there is no `/api` on them, so the browser is pointed at a
  backend by `dist/config.json` (written at build time by `scripts/pages-config.mjs`), and
  the backend must allow both origins via `APP_ALLOWED_ORIGINS`.
- **Container** → two GHCR images (nginx-served SPA + proxy); nginx reverse-proxies
  `/api/` so that path is same-origin and needs no CORS.

Full runbook, including the idempotent `scripts/cloudflare-domain.mjs` that provisions the
custom domain and DNS: `docs/DEPLOYMENT.md`.

## Cross-repo connections

- Connects to CI-Server for memory data and LLM chat



## Multi-agent safety

Multiple AI agents work these repos in parallel. Never use `git reset --hard`, `git clean -f`, or any destructive git command without explicit confirmation from the user.

## Licence

This repository is public. Its code is licensed under the PolyForm Noncommercial License 1.0.0 ([LICENSE](LICENSE)); the bundled third-party avatars, animations and props keep their own terms ([NOTICE.md](NOTICE.md)).

<!-- agent-sync:specs:begin -->
<!-- Managed by CI Agent Sync from .agent-configs/specs.toml. Edit the registry, then run `agentctl spec block --apply`. -->
## Specifications and verification

This repository keeps its formal and executable specifications in `.agent-configs/specs.toml`. Each entry names its tool, its artefacts, the code it covers and its `check` command.

1. Before you change behaviour that a registry entry covers, read the entry and its artefacts.
2. If the change alters a rule, change the spec first and make its check pass. A counterexample becomes a regression test before the fix.
3. Before you push, run each entry's check, or `agentctl spec check --repo .` where CI Agent Sync is installed. A skipped check is not a pass, and neither is a check that cannot find its toolchain: it fails a required entry and warns for any other.
4. A doc claim about behaviour cites a spec id, a claim id or a test. Do not type product facts by hand.
5. Do not weaken a spec without the owner's review: no assume, axiom, havoc, {:verify false}, deleted invariant, lowered bound or gate downgrade.
6. The PR body carries a verification block: which entries ran, on which commit, with which seed, bound or depth.

| Entry | Tool | Status | Gate |
| --- | --- | --- | --- |
| `component-stories` | storybook | conformance | advisory |
| `conversation-machine` | other | conformance | advisory |

Planned: `engine-pure-functions` (lemmascript, AV-2), `face-rig-write-contract` (property, AV-2), `proxy-wire-contracts` (effect-schema, AV-3).

The registry format, the verification policy and the toolchain recipes are in CI-Agent-Sync's [integrations/verification/](https://github.com/companionintelligence/CI-Agent-Sync/tree/main/integrations/verification). Its skills are in [skills/](https://github.com/companionintelligence/CI-Agent-Sync/tree/main/skills): `npx skills add companionintelligence/CI-Agent-Sync`.
<!-- agent-sync:specs:end -->
