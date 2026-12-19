# Camel AI Integrations

[Panduan pengguna Codex di Windows (Bahasa Indonesia)](PANDUAN-CAMEL-MCP.md)

Apply the updated server/src/db/schema.sql through the normal database migration before deploying the server and client. Keep Authorization headers out of proxy logs. Serve the API over HTTPS. The MCP process runs on the user's machine and needs Node 22 or later. Distribute scripts/camel-mcp.mjs from this release together with the optional .agents/skills/camel-ai skill.

1. Open Settings → AI Integrations in the intended workspace. Note its numeric ID. Select the minimum permissions and generate a named token. Copy it once to your local secret store.
2. Configure an MCP stdio server named camel in the AI client. Set command to node and pass the absolute path to camel-mcp.mjs as its only argument. Supply CAMEL_URL (for example https://camel.ggfsystem.com), CAMEL_WORKSPACE (numeric ID) and CAMEL_TOKEN via the client's protected environment. Never commit a token. For local development use http://localhost:3001. If the API listens on another port, set CAMEL_URL to that origin.
3. Restart the MCP connection and ask to list board tasks. Read allows board, card details, workspace members, comments and checklist. Choose create for new tasks, update for fields and checklist, move for status changes, comment for posting and delete only if needed. Write responses may include the affected card.
4. Use Settings → AI Integrations → Revoke to disconnect. Membership removal also invalidates the token. A password change does not. Reconnect with a new token on expiry. A 401 indicates invalid access, 403 missing permission and 409 a stale version.

Example Codex configuration with environment variables supplied by the launching process

```toml
[mcp_servers.camel]
command = "node"
args = ["C:/tools/camel-mcp.mjs"]
env_vars = ["CAMEL_URL", "CAMEL_WORKSPACE", "CAMEL_TOKEN"]
```

The skill guides confirmation and progress reports. The server enforces workspace, identity and scope on each request. Clients with a write token can write directly. Keep tool approval enabled in your client. This integration does not automatically watch Git or run background agents.
