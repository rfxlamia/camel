# Camel AI integrations

## Connect Codex CLI

Follow the [device setup guide](PANDUAN-CAMEL-MCP.md) on Windows, Linux or macOS. Start in **Settings → AI Integrations**. The five-minute setup code is for one claim. Approve the six digits from your own installer in the same Camel session. The installer prints a registration command only after local storage and access checks succeed.

## Deploy

Apply the database schema via the normal migration before serving the new API and client together. Serve the web app and its same-origin `/api/` proxy over HTTPS. Keep authorization headers and setup request and response bodies out of logs. Disable caching for the setup API. Include [the standalone Node script](../client/public/downloads/camel-mcp.mjs) in the web build. Verify that `/downloads/camel-mcp.mjs` returns JavaScript, including on a cold deployment. A 200 response with the SPA fallback is invalid. The repository entry under scripts is a development wrapper.

The web origin is the API origin. The script adds `/api/ai/<workspaceId>` itself. For local development open the worktree client on localhost and keep its API proxy running. No production URL or port is hardcoded.

## Existing integrations

Existing stdio registrations continue to accept CAMEL_URL, CAMEL_WORKSPACE and CAMEL_TOKEN from the launching process. Use a trusted credential provider and an absolute path to the downloaded file. Do not paste existing credentials into a prompt.

```toml
[mcp_servers.camel]
command = "node"
args = ["/absolute/path/to/camel-mcp.mjs"]
env_vars = ["CAMEL_URL", "CAMEL_WORKSPACE", "CAMEL_TOKEN"]
```

The optional camel-ai skill guides confirmation and progress reports. The server checks workspace, membership and scopes for every request. Keep tool approvals enabled. This integration does not automatically watch Git or run background agents.
