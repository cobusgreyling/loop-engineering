# Ship and Watch Starter

Scaffold for the [Ship and Watch](../../patterns/ship-and-watch.md) loop: deploy an app through the Floo MCP server, then loop on deploy status and logs.

## Quick Start

1. Copy the state template:
   ```bash
   cp starters/ship-and-watch/ship-and-watch-state.md.example ship-and-watch-state.md
   ```

2. Connect your harness to the Floo MCP server (Streamable HTTP, nothing to install):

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

   Set `FLOO_KEY` to your Floo API key in the environment or a secrets store. Never write it into the state file or a commit. Docs: https://getfloo.com/docs/guides/mcp

3. Start in L1 report-only mode (Grok):
   ```bash
   /loop 15m Check the watched app on Floo. Update ship-and-watch-state.md. Read the latest deploy status and logs since the last check, classify errors (healthy, app, config, platform), and report. Do not redeploy fixes in week one.
   ```

4. After a week of classifications matching your judgment, enable L2: config fixes via `set_env_var` and minimal code fixes in a worktree, each verified by a separate verifier sub-agent before redeploying. Cap fix attempts at 3 per incident, then escalate.

## Limits

- Max fix attempts per incident: 3
- Auto-redeploy: **disabled** in week one (L1)
- Human gates: auth, payments, secrets, database schema, first deploy of a new production app
