import assert from "node:assert/strict";
import test from "node:test";
import {
	install,
	quote,
	vault,
} from "../client/public/downloads/camel-mcp.mjs";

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

test("registration preserves apostrophes in script paths", () => {
	for (const mark of "'‘’‚‛") {
		const path = "C:\\Users\\O" + mark + "Brien\\camel.mjs";
		assert.equal(
			quote(path, "win32"),
			"'" + path.replace(mark, mark + mark) + "'",
		);
	}
	assert.equal(quote("O'Brien", "linux"), "'O'\\''Brien'");
});

test("failed board verification leaves no local entry", async () => {
	const { opts } = mock({ board: "{}" });
	opts.store = () => assert.fail("must verify before saving");
	await assert.rejects(install(opts), /Invalid board response/);
});
test("failed readback removes only the new credential", async () => {
	const { opts } = mock();
	const calls = [];
	opts.store = (key, value) => {
		calls.push([key, value]);
	};
	await assert.rejects(install(opts), /Credential not saved/);
	assert.deepEqual(
		calls.map(([key]) => key),
		Array(3).fill(calls[0][0]),
	);
	assert.equal(calls.at(-1)[1], null);
});
for (const [os, operation] of [
	["darwin", "delete-generic-password"],
	["linux", "clear"],
	["win32", "Remove-Item"],
]) {
	test("targeted credential cleanup on " + os, () => {
		const key = "a".repeat(64);
		vault(key, null, os, (_cmd, args, { input }) => {
			assert.equal(input, undefined);
			assert.ok(args.join(" ").includes(operation));
			assert.ok(args.join(" ").includes("camel-" + key));
			return { status: 0 };
		});
	});
}

test("transient redemption failures back off without repeating the claim", async () => {
	const { opts, paths } = mock();
	const send = opts.send,
		delays = [];
	const failures = [null, 429, 503];
	opts.pause = async (ms) => delays.push(ms);
	opts.send = async (url, init) => {
		if (url.endsWith("/redeem") && failures.length) {
			const status = failures.shift();
			if (!status) throw new TypeError("offline");
			return new Response(null, { status });
		}
		return send(url, init);
	};
	await install(opts);
	assert.deepEqual(delays, [2000, 4000, 8000, 10000, 2000]);
	assert.equal(paths.filter((p) => p === "claim").length, 1);
});
test("lost redemption response warns on terminal 404", async () => {
	const { opts, log } = mock({ deny: true });
	const send = opts.send;
	let lost = true;
	opts.send = async (url, init) => {
		if (lost && url.endsWith("/redeem")) {
			lost = false;
			throw new DOMException("timeout", "TimeoutError");
		}
		return send(url, init);
	};
	await assert.rejects(install(opts), /Setup unavailable/);
	assert.match(log.join(" "), /revoke the new token/);
});
