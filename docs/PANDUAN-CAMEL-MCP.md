# Connect Codex CLI to Camel MCP

Use a trusted computer with Node.js 22 or newer and Codex CLI. Check `node -v`, `codex --version` and `codex mcp list` before starting.

| Operating system | Requirements |
| --- | --- |
| Windows | PowerShell and your Windows account for DPAPI |
| macOS | Terminal with Zsh and an unlocked Keychain |
| Linux | Bash, secret-tool (libsecret-tools) and an unlocked Secret Service |

## Pair your device

1. Select the intended workspace and open **Settings → AI Integrations**. Name the token, select a lifetime of 7, 30 or 90 days and choose the minimum permissions. Start with **Read board** for a read-only test.
2. Click **Generate token**. Check the operating system and click **Copy setup instructions**. Paste once into a trusted local agent. Keep Camel open. The instructions include a temporary code valid for five minutes. Keep the clipboard private.
3. Check the server origin and download path. The installer uses the same domain as the page. Your agent should save a separate script for this installation outside any repository. Never approve a different origin or share an existing token.
4. Enter the six digits shown by your running installer into Camel and click **Approve device**. Cancel an unexpected request. If time runs out, generate new instructions.
5. Check the terminal for successful storage and verification. The agent runs the printed Codex registration command with a unique name. Confirm it in `codex mcp list`, restart Codex and ask it to list board columns and task counts without changing anything. Compare with Camel. Without read permission the installer only checks the granted scopes.

## Permissions

| Permission | Access |
| --- | --- |
| Read board | Cards, members, comments and checklists |
| Create tasks | New cards with descriptions and initial checklists |
| Edit tasks and checklists | Fields, assignments, due dates and checklist items |
| Move tasks | Card position and status |
| Post comments | Comments under your identity |
| Delete tasks | Card deletion |

## Disconnect or recover

Use **Revoke** under **Your active tokens** first. A password change does not revoke tokens. Remove the matching registration with `codex mcp remove <name>`. For rotation, pair a new device and verify access before revoking the old token. If a credential may have leaked, revoke it immediately.

If installation fails after approval, check the active list and revoke the newly issued token before retrying. A token may have been issued even if storage or registration failed. Reopen Settings to refresh after a lost connection.

For HTTP 401, check membership and expiration. For 403 or missing tools, check permissions. For 409, read the current card again before retrying. Check the board before repeating a write after a connection failure.

See [deployment and legacy configuration](AI-INTEGRATIONS.md).
