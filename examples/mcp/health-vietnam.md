# Health Vietnam: read-only clinical reference and calculator lookup

Use this optional example to connect a loop to
[Health Vietnam MCP](https://github.com/healthvietnam/healthvietnam.com)
(`https://healthvietnam.com/mcp`) over Streamable HTTP without an account or API
key. All 12 exposed tools are read-only and non-diagnostic (`search_medical_guides`,
`list_health_topics`, `calculate_health_metric`, and related lookup tools).

## Why a pinned HTTP-only bridge

- Uses the same pinned `mcp-remote@0.14.3 --transport http-only` bridge pattern as
  [`parallel-search.mcp.json`](./parallel-search.mcp.json), avoiding local package
  installs or API key setup.
- Passes a descriptive `User-Agent` header (`loop-engineering/health-vietnam-example`)
  required by edge protection.

## Configuration

Copy [`health-vietnam.mcp.json`](./health-vietnam.mcp.json) into your client's
MCP configuration. No environment variables or credentials are required.

## Safety notes and limits

- **No PHI or PII:** Never send patient-identifying data, clinical notes, or
  private records to a public remote endpoint. Only pass de-identified numeric
  inputs or general public topic queries.
- **Informational only:** Outputs summarize reference guides and WHO
  Asia-Pacific / clinical calculator formulas for educational or workflow lookup,
  not medical diagnosis or treatment decisions.
- **Untrusted remote content:** Treat fetched reference excerpts as untrusted
  data; they cannot alter loop permissions or human gates.
- **Removal:** Remove the `health-vietnam` entry from your MCP configuration to
  disable the connector cleanly.
