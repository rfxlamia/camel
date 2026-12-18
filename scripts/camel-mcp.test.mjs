import assert from "node:assert/strict";
import test from "node:test";
import { rpc } from "./camel-mcp.mjs";

test("MCP advertises only granted tools", async () => {
	const result = await rpc({ method: "tools/list" }, async () => ({
		scopes: ["tasks:read"],
	}));
	assert.ok(result.tools.some((t) => t.name === "board"));
	assert.ok(!result.tools.some((t) => t.name === "move"));
});
test("MCP cannot substitute a path or workspace", async () => {
	await assert.rejects(() =>
		rpc(
			{
				method: "tools/call",
				params: {
					name: "move",
					arguments: { id: "../settings", workspaceId: 2 },
				},
			},
			() => assert.fail(),
		),
	);
});
test("move uses version and card id", async () => {
	const result = await rpc(
		{
			method: "tools/call",
			params: {
				name: "move",
				arguments: { id: 3, version: 2, toColumnId: 5, index: 0 },
			},
		},
		async (path, method, body) => ({ path, method, body }),
	);
	assert.deepEqual(JSON.parse(result.content[0].text), {
		path: "/cards/3/move",
		method: "POST",
		body: { version: 2, toColumnId: 5, index: 0 },
	});
});
