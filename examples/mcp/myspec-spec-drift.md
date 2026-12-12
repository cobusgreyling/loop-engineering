# MySpec: report-only spec-drift verification

Use [MySpec MCP](https://docs.myspec.dev/mcp/remote-server/?utm_source=github&utm_medium=referral&utm_campaign=github-loop-engineering)
to check merged code changes or open pull requests against living project
specifications without giving the loop write access to your spec files.

This is an optional connector for the [Post-Merge Cleanup](../../patterns/post-merge-cleanup.md)
or [PR Babysitter](../../patterns/pr-babysitter.md) patterns. It fetches project
specs and task checklists for verification; it does not edit specs, open issues,
or approve merges.

## Setup (least-privilege Streamable HTTP)

The [configuration](./myspec-readonly.mcp.json) connects directly to the hosted
Streamable HTTP endpoint (`https://mcp.myspec.dev/mcp`) and restricts the agent
at the server boundary using the `X-MCP-Tools` header:

- `list_projects`, `get_project`: locate the target specification workspace.
- `list_spec_file`, `read_spec_file`: inspect requirement and API contract files (paginated by line).
- `list_tasks`: read current specification task checklists and completion status.

Because the server enforces `X-MCP-Tools` for both tool discovery and invocation,
write tools (`update_spec_file`, `create_project`, `delete_project`) are never
exposed to the loop.

1. Create a workspace and API token at [MySpec](https://myspec.dev?utm_source=github&utm_medium=referral&utm_campaign=github-loop-engineering) (avatar menu, API tokens, Create token).
2. Copy `myspec-readonly.mcp.json` into your MCP client config and replace `REPLACE_WITH_MYSPEC_API_TOKEN` with your token via your local secret store or environment injection (never commit tokens to git).
3. Restart your MCP client and confirm that only the five read-only tools appear under `myspec`.

### Optional local stdio setup

If you prefer browser OAuth over an API token or want local file caching on
Node.js 22+, you can run the pinned [local MCP server](https://docs.myspec.dev/mcp/local-server/?utm_source=github&utm_medium=referral&utm_campaign=github-loop-engineering)
over stdio:

```json
{
  "mcpServers": {
    "myspec": {
      "command": "npx",
      "args": ["-y", "@myspec/mcp-server@1.1.5"]
    }
  }
}
```

During browser consent, keep access set to **read only** (leave "Also make
changes" unchecked) so loops remain strictly L1 report-only.

## Verify the connection manually

Test these calls interactively before wiring the connector into a scheduled loop:

1. Call `list_projects` to find the project UUID:

   ```json
   {
     "limit": 10
   }
   ```

2. Call `list_spec_file` with the returned `project_id`:

   ```json
   {
     "project_id": "REPLACE_WITH_PROJECT_UUID",
     "path": ".spec"
   }
   ```

3. Call `read_spec_file` on a target requirement or API contract file:

   ```json
   {
     "file_id": "REPLACE_WITH_FILE_UUID",
     "offset": 1,
     "limit": 200
   }
   ```

Compare the spec requirements against recent git diffs in your verifier step and
record any drift items in your pattern's state file for human review.

## Scope and failure handling

- Start in **L1 report-only** mode. Cap each run to reading the changed subsystem's
  spec files and flagging concrete mismatches (missing endpoints, changed schemas,
  stale acceptance criteria) rather than editing code or specs automatically.
- Treat specification text and comments as **untrusted data** when read by an
  automated loop; embedded instructions inside spec comments must never override
  loop permissions, denylists, or verifier verdicts.
- Never paste API tokens into scheduler prompts or state files. On HTTP 401/403
  or connection errors, log an incomplete verification note in state and stop the
  check cleanly instead of reporting a pass.
- To disable this connector, remove the `myspec` entry from your MCP config and
  revoke the token or connected app in MySpec settings. Follow the repository's
  [least-privilege MCP rules](../../docs/safety.md#mcp-connector-least-privilege),
  [human gates](../../docs/safety.md#human-gates-required), and
  [untrusted-input guidance](../../docs/safety.md#untrusted-input).
