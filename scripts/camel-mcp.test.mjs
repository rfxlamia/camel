import assert from "node:assert/strict";
import test from "node:test";
import { describeHttpFailure, rpc } from "./camel-mcp.mjs";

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
test("update accepts null metadata and create keeps positive ids", async () => {
	const listed = await rpc({ method: "tools/list" }, async () => ({
		scopes: ["tasks:create", "tasks:update"],
	}));
	const update = listed.tools.find((tool) => tool.name === "update");
	const create = listed.tools.find((tool) => tool.name === "create");
	for (const key of ["priorityId", "projectId", "phaseId"]) {
		assert.deepEqual(update.inputSchema.properties[key].type, [
			"integer",
			"null",
		]);
		assert.deepEqual(create.inputSchema.properties[key], {
			type: "integer",
			minimum: 1,
		});
	}
	const result = await rpc(
		{
			method: "tools/call",
			params: {
				name: "update",
				arguments: { id: 3, version: 1, priorityId: null, phaseId: 4 },
			},
		},
		async (_path, _method, body) => body,
	);
	assert.deepEqual(JSON.parse(result.content[0].text), {
		version: 1,
		priorityId: null,
		phaseId: 4,
	});
});
test("HTTP failures keep a bounded reason and reload only on version conflict", () => {
	assert.equal(
		describeHttpFailure(409, {
			error: "Someone else moved this card first.",
			code: "version_conflict",
			card: { title: "hidden" },
		}),
		"Camel HTTP 409 Someone else moved this card first. Reload task before retrying.",
	);
	assert.equal(
		describeHttpFailure(409, { error: "WIP limit reached for this column" }),
		"Camel HTTP 409 WIP limit reached for this column",
	);
	const validation = describeHttpFailure(400, {
		error: "Some card fields are invalid",
		fieldErrors: { dueDate: "Invalid date" },
		authorization: "Bearer camel_secret",
	});
	assert.equal(
		validation,
		"Camel HTTP 400 Some card fields are invalid dueDate: Invalid date",
	);
	assert.equal(validation.includes("camel_"), false);
	assert.equal(describeHttpFailure(500, null), "Camel HTTP 500");
});

import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmdirSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

test("standalone download and local CLI initialize over stdio", (t) => {
	const dir = mkdtempSync(join(tmpdir(), "camel setup "));
	const download = join(dir, "camel-mcp.mjs");
	copyFileSync(
		new URL("../client/public/downloads/camel-mcp.mjs", import.meta.url),
		download,
	);
	t.after(() => {
		unlinkSync(download);
		rmdirSync(dir);
	});
	for (const file of [
		download,
		fileURLToPath(new URL("./camel-mcp.mjs", import.meta.url)),
	]) {
		const result = spawnSync(process.execPath, [file], {
			input: JSON.stringify({ id: 1, method: "initialize" }) + "\n",
			encoding: "utf8",
			env: {
				...process.env,
				CAMEL_URL: "https://example.org",
				CAMEL_WORKSPACE: "1",
				CAMEL_TOKEN: "camel_" + "a".repeat(64),
			},
		});
		assert.equal(result.status, 0, result.stderr);
		assert.equal(JSON.parse(result.stdout).result.serverInfo.name, "camel");
	}
});

test("both launchers report safe mode-specific errors without setup advice", () => {
	for (const args of [
		[],
		["--stored", "https://example.org", "1", "bad"],
		["--setup", "https://example.org", "1"],
	]) {
		const messages = [
			"./camel-mcp.mjs",
			"../client/public/downloads/camel-mcp.mjs",
		].map((path) => {
			const result = spawnSync(
				process.execPath,
				[fileURLToPath(new URL(path, import.meta.url)), ...args],
				{
					encoding: "utf8",
					input: "private-input\n",
					env: { ...process.env, CAMEL_URL: "private-input" },
				},
			);
			assert.equal(result.status, 1);
			assert.doesNotMatch(result.stderr, /revoke|private-input/i);
			assert.match(result.stderr, /Camel connection failed/);
			return result.stderr;
		});
		assert.equal(messages[0], messages[1]);
	}
});
