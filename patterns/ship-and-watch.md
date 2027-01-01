# Ship and Watch Loop

**Goal**: Deploy a web app to production through the Floo MCP server, then loop on Floo deploy status, logs, and health, redeploying minimal fixes until the app stays healthy or a human takes over.

Floo is a platform that runs agents' web apps in production: hosting, Postgres, sign-in for people and agents, scheduled jobs, file storage, secrets, and logs, managed through its remote MCP server. This pattern treats that MCP server as the loop's deployment and observability surface, the same way CI Sweeper treats CI status.

## Scheduling

**Recommended**:
- Grok: `/loop 15m /ship-and-watch check`
- Claude Code: `/loop 15m` with the prompt in [Tool-Specific Notes](#tool-specific-notes)
- Codex: Automation every 15–30 minutes during an active ship, hourly once stable
- GitHub Actions: not a fit for the deploy step itself; use it only to trigger a watch run on a schedule

Run fast (15m) right after a deploy, then back off to hourly once the app has been healthy for a full day. Stop the loop entirely when the watch window ends; a healthy app does not need a standing loop.

## Required Skills

- `floo-deploy` — Connects to the Floo MCP server, creates or selects the app, sets required env vars, and runs a deploy (`create_app`, `plan_deploy`, `list_deploys`).
- `log-triage` — Reads Floo logs (`get_logs`) and deploy status, and classifies what it finds: healthy, app error, config error (missing env var or secret), or platform error.
- `minimal-fix` — Produces the smallest possible change that addresses a specific log error or failed deploy.
- `loop-guard` — Circuit breaker: log each redeploy attempt and stop after the attempt cap instead of redeploying the same failure.

## State

Keep a small `ship-and-watch-state.md` with:

- App and org being watched
- Current deploy + status
- Last log check + classification
- Fix attempts so far

Example state entry:
```markdown
- my-app (org: my-org)
  Deploy: #42 succeeded 2026-12-08 14:20 UTC
  Health: responding, no errors in last 1h of logs
  Last action: Set DATABASE_URL via set_env_var, redeployed
  Attempts: 1/3
  Human decision: none pending
```

## How the Loop Runs (Typical Cycle)

1. Connect to the Floo MCP server (see [Floo MCP Setup](#floo-mcp-setup)) and run `list_orgs` / `list_apps` to confirm the target app.
2. If a deploy is pending or requested: run `plan_deploy`, review the plan, then deploy. Record the deploy in state.
3. Poll `list_deploys` until the deploy finishes. If it failed, read `get_logs` and classify the failure.
4. Once live, check logs on each tick:
   - Healthy (no new errors) → update state, exit early.
   - Config error (missing env var, bad secret) → fix with `set_env_var` and redeploy.
   - App error → spawn a sub-agent with `minimal-fix` in a worktree, verify, then redeploy.
   - Platform error or repeated identical failure → stop and escalate to a human.
5. Write the outcome (deploy id, log classification, action taken) back to state.
6. Anything ambiguous or high-risk → surface to a human with the relevant log excerpt.

## Floo MCP Setup

Floo's MCP server is remote (Streamable HTTP), so there is nothing to install or run locally. Point any MCP-capable harness at it:

```json
{
  "mcpServers": {
    "floo": {
      "url": "https://api.getfloo.com/mcp",
      "headers": {
        "Authorization": "Bearer ${FLOO_KEY}"
      }
    }
  }
}
```

- `FLOO_KEY` is the user's Floo API key, kept in the environment or a secrets store, never in the state file or a commit. OAuth sign-in is also supported where the harness offers it.
- Tools the loop uses most: `list_orgs`, `list_apps`, `create_app`, `plan_deploy`, `list_deploys`, `get_logs`, `set_env_var`.
- Docs: https://getfloo.com/docs/guides/mcp

## Circuit Breaker

This is a fix-capable (L2) pattern once redeploys are enabled. Cap fix attempts per incident (3 is a good default) and count them in state. When the cap is hit, or the same log error survives two redeploys, stop and escalate with the log excerpt and what was already tried. Never loop redeploys against a failing platform or a missing secret a human has to supply. See [docs/safety.md](../docs/safety.md).

## Verification Strategy

- Never let the sub-agent that wrote a fix judge its own redeploy.
- Use a separate verifier sub-agent (maker/checker) that must explicitly confirm:
  - The new deploy succeeded (`list_deploys`).
  - The original error no longer appears in `get_logs` after the redeploy.
  - No unrelated env vars or app settings were changed.
- Week one runs L1: the loop deploys only on explicit request and otherwise reports log findings without redeploying fixes.

## Human Handoff Points

- Deploys to a production app the loop has not shipped before
- Changes touching auth, payments, secrets, or database schema
- Missing secrets or credentials only a human can provide
- Max fix attempts reached on the same failure
- Log errors that point at user data or a possible security issue

## Tool-Specific Notes

**Grok Build TUI**:
- Run with `/loop 15m /ship-and-watch check`.
- Use worktree isolation for any fix attempts before redeploying.

**Claude Code**:
- Add the Floo server with `claude mcp add --transport http floo https://api.getfloo.com/mcp --header "Authorization: Bearer $FLOO_KEY"`.
- Combine with `/goal` for "keep working until the app is deployed and its logs are clean for one hour".

**Codex**:
- Add the same Streamable HTTP server (URL + `Authorization: Bearer` header from `FLOO_KEY`) to the Codex MCP config, then run an Automation for the watch cadence.

**General**:
- The loop's state file and comments should name the deploy id and log window checked, so a human can reproduce any finding in the Floo dashboard.

## Failure Modes & Mitigations

| Failure | Mitigation |
|---------|------------|
| Redeploy loop on the same error | Attempt cap in state; escalate with log excerpt after 3 tries |
| Missing env var looks like an app bug | Classify config errors separately; fix via `set_env_var` before touching code |
| Treating stale logs as current errors | Record the log window checked each tick; only act on errors after the latest deploy |
| Secret leaked into state or logs | `FLOO_KEY` and app secrets live in env/secrets store only; state records names, never values |
| Loop watches forever | Fixed watch window; back off to hourly, then stop when healthy for a full day |

## Cost Profile

| Scenario | Tokens/run | Notes |
|----------|------------|-------|
| No-op (app healthy) | ~4k | **Target most runs** — one log check, exit early |
| Watch pass with findings | ~40k | Log read + classification + state update |
| Fix + redeploy (L2) | ~150k | Worktree fix + verifier + redeploy + log recheck |

**Cadence**: 15m-1h · **Tier**: medium · **Suggested daily cap**: 500k tokens · **Early exit required**

## Success Metrics

- Time from first deploy to a full hour of error-free logs.
- Number of incidents resolved by a config fix (`set_env_var`) vs a code fix.
- Repeat failure rate (same log error returning within 48h of a "fixed" redeploy).

Start in L1 report-only mode for the first app. Enable redeploys only after the loop's log classifications have matched human judgment for a week.
