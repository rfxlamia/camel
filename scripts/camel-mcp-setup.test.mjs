import assert from "node:assert/strict";
import test from "node:test";
import { install, vault } from "../client/public/downloads/camel-mcp.mjs";

const code = "setup_" + "1".repeat(64),
	device = "device_" + "2".repeat(64),
	token = "camel_" + "3".repeat(64);
const origin = "https://example.org";
function mock({
	board = JSON.stringify({ columns: [] }),
	read = true,
	deny = false,
	fail = false,
} = {}) {
	const log = [],
		paths = [];
	let saved,
		tries = 0;
	const opts = {
		origin,
		workspace: "12",
		code,
		write: (text) => log.push(text),
		pause: async () => undefined,
		store: (_key, value) => {
			if (fail) throw Error("locked");
			if (value) saved = value;
			return saved;
		},
		send: async (url, init) => {
			assert.equal(init.redirect, "error");
			assert.ok(url.startsWith(origin + "/api/ai/12/"));
			const path = new URL(url).pathname.split("/").pop();
			paths.push(path);
			if (path === "claim") {
				assert.deepEqual(JSON.parse(init.body), { code });
				return Response.json({ match: "123456", device });
			}
			if (path === "redeem") {
				assert.deepEqual(JSON.parse(init.body), { device });
				if (deny) return new Response(null, { status: 404 });
				return tries++
					? Response.json({ token })
					: new Response(null, { status: 202 });
			}
			assert.equal(init.headers.Authorization, "Bearer " + token);
			assert.equal(init.method, "GET");
			if (path === "board") return new Response(board);
			return Response.json({
				scopes: read ? ["tasks:read"] : ["tasks:create"],
			});
		},
	};
	return { opts, log, paths };
}
for (const read of [true, false])
	test("setup honors read=" + read, async () => {
		const { opts, log, paths } = mock({ read });
		await install(opts);
		assert.deepEqual(paths, [
			"claim",
			"redeem",
			"redeem",
			"grants",
			...(read ? ["board"] : []),
		]);
		assert.match(log.join(" "), /123456.*codex mcp add camel-[a-f0-9]+/s);
		for (const secret of [code, device, token])
			assert.ok(!log.join("").includes(secret));
	});
for (const reason of ["deny", "fail"])
	test("no registration on " + reason, async () => {
		const { opts, log } = mock({ [reason]: true });
		await assert.rejects(install(opts));
		assert.ok(!log.join("").includes("mcp add"));
	});
for (const platform of ["linux", "win32", "darwin"])
	test(platform + " uses stdin and retrieves the same key", () => {
		const calls = [];
		const run = (cmd, args, opts) => {
			calls.push({ cmd, args, input: opts.input });
			return { status: 0, stdout: token };
		};
		const key = "a".repeat(64);
		vault(key, token, platform, run);
		assert.equal(vault(key, undefined, platform, run), token);
		assert.ok(calls[0].input.includes(token));
		for (const { args } of calls) {
			assert.ok(!args.join("").includes(token));
			assert.ok(args.join("").includes(key) || platform === "darwin");
		}
	});
for (const board of ["<html>Not a board</html>", "{}", '{"columns":{}}']) {
	test("rejects invalid board response: " + board, async () => {
		const { opts, log } = mock({ board });
		await assert.rejects(install(opts));
		assert.ok(!log.includes("Board read verified."));
		assert.ok(!log.some((line) => line.startsWith("codex mcp add")));
	});
}
