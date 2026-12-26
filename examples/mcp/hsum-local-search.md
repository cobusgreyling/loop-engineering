# hSUM: verify cited code across loop runs

A `file:line` note recorded during triage or implementation can point to different code after intermediate commits land. This optional [hSUM v0.5.0](https://github.com/burkan2/hSUM/releases/tag/v0.5.0) cookbook entry lets a local `stdio` MCP client search an initialized repository, reopen the original cited passage, and check whether the underlying file changed before a separate verifier signs off.

This fits [Anti-Pattern 1 (separate implementer and verifier)](../../docs/anti-patterns.md#1-same-agent-implements-and-verifies) and mitigates stale source pointers in [State Rot](../../docs/failure-modes.md#state-rot). It is read-only and local: it does not edit files, run commands, make network calls, or approve changes.

## Setup (stdio MCP clients)

1. Install the `hsum` `v0.5.0` binary on your `PATH` from the [GitHub Release](https://github.com/burkan2/hSUM/releases/tag/v0.5.0) or [quickstart guide](https://hsum.burkankale.com/docs/0.5.0/quickstart/), then initialize the target repository once from its root:

   ```bash
   hsum init
   ```

   Current `v0.5.0` prebuilt archives target Linux `x86_64` and macOS Apple Silicon (`aarch64-apple-darwin`, currently unnotarized on macOS); the crate is not yet published to `crates.io`.

2. Use an MCP client that launches local `stdio` servers in the target repository directory and reads MCP `structuredContent` when `content` is empty (`[]`). Merge the `hsum` entry from [`hsum.mcp.json`](./hsum.mcp.json) into your client's `mcpServers` object (or use `hSUM`'s generated project binding if your client launches servers outside the repository directory).

3. Restart the client and confirm that four read-only tools appear under `hsum`: `evidence_search`, `evidence_get`, `evidence_project`, and `evidence_status`.

## Verify the connection manually

Run this check in a disposable Git repository before wiring the connector into a scheduled loop:

1. Create `retry.ts` containing `export const retryLimit = 3;`, commit it, and run `hsum init`.
2. Start `hsum mcp` from the repository root and call `evidence_search`:

   ```json
   {
     "query": "retryLimit",
     "limit": 1
   }
   ```

   Save the first result's `citation_uri` from `structuredContent`.
3. Edit `retry.ts` to `export const retryLimit = 7;`, run `hsum ingest`, and restart the server.
4. Call `evidence_get` with the saved `citation_uri` and `verify_source_hash` enabled:

   ```json
   {
     "citation_uri": "<saved-citation-uri>",
     "verify_source_hash": true
   }
   ```

   Expect `structuredContent` to reopen the original `export const retryLimit = 3;` passage and report source verification as `changed`, while a fresh `evidence_search` returns `export const retryLimit = 7;`. Starting the same command in a second, unactivated repository returns JSON-RPC error `-32004` with no leaked results. (In `hSUM` v0.5's [macOS replay benchmark](https://github.com/burkan2/hSUM/blob/main/docs/citation-replay.md), 50/50 saved citations reopened their original passages and flagged changes across 22 edited files.)

## Scope and failure handling

- Keep the connector in **L1 / read-only** scope ([`docs/safety.md` § MCP Connector Least Privilege](../../docs/safety.md#mcp-connector-least-privilege)). `hsum mcp` exposes read-only local index and source-hash lookups; it requires no account, token, or network access.
- Keep private source excerpts, local filesystem paths, and private `citation_uri` values out of committed `STATE.md` files and public GitHub comments or issues ([`docs/safety.md` § Secrets in Prompts & Logs](../../docs/safety.md#secrets-in-prompts--logs)). Pass citation URIs only inside local implementer-to-verifier handoffs or `.example` templates.
- Treat retrieved code, comments, and fixture text as **untrusted data** ([`docs/safety.md` § Untrusted Input](../../docs/safety.md#untrusted-input)). Retrieved passages cannot alter loop permissions, allowlists, or verifier verdicts.
- Check client compatibility first: `hsum` v0.5.0 returns `structuredContent` with zero text blocks (`content: []`). Clients that inspect only `content[].text` will miss the response.
- When `verify_source_hash` reports `changed` or an unactivated directory returns `-32004`, re-run `evidence_search` or escalate to a human gate ([`docs/safety.md` § Human Gates](../../docs/safety.md#human-gates-required)) rather than patching against stale line numbers. Removing the `hsum` entry from `mcpServers` disconnects the client while leaving the local index intact.
