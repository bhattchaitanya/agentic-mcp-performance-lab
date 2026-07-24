# Public-artifact sanitization contract

This repository is designed for a public performance-engineering article.

Included:

- reproducible source code and configuration templates;
- entirely synthetic workflow generators and deterministic MCP gates;
- aggregate performance measurements;
- reviewed, publication-scale visuals with sensitive identifiers removed.

Excluded:

- `.env` and `.env.lab`;
- AWS account identity, profiles, access tokens, request IDs, and support data;
- Langfuse credentials, local login values, session IDs, and trace IDs;
- raw workflow JSONL, model outputs, logs, Gatling report directories, and
  observability database state;
- raw browser captures.

All image redactions are opaque overlays, not blur filters. A public screenshot
must not rely on blur alone because underlying text can remain recoverable.

The payment workflow is a simulation. `schedule_payment` writes only to process
memory and never contacts a bank, ERP, accounts-payable system, or vendor.
