import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const script = new URL("./strip-purge-switch.sh", import.meta.url).pathname;

function strip(content) {
	const dir = mkdtempSync(join(tmpdir(), "strip-purge-"));
	try {
		const file = join(dir, ".env");
		writeFileSync(file, content);
		execFileSync("bash", [script, file]);
		return readFileSync(file, "utf8");
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

test("removes the purge switch in every form dotenv reads", () => {
	const lines = [
		"TRASH_PURGE=on",
		"  TRASH_PURGE = on",
		"export TRASH_PURGE=dry-run",
		"TRASH_PURGE: on",
		"TRASH_PURGE_ACCEPT_MISSING_FILES=true",
	];
	assert.equal(strip(`A=1\n${lines.join("\n")}\nB=2\n`), "A=1\nB=2\n");
});

test("keeps everything else, and a file that becomes empty", () => {
	const kept = "# TRASH_PURGE=on\nOTHER_TRASH_PURGE=on\n";
	assert.equal(strip(kept), kept);
	assert.equal(strip("TRASH_PURGE=on\n"), "");
});

test("wt-new strips the env file it copies", () => {
	const worktree = readFileSync(
		new URL("./worktree.sh", import.meta.url),
		"utf8",
	);
	assert.match(
		worktree,
		/cp "\$main_root\/server\/\.env" "\$env_file"\n\tbash .*strip-purge-switch\.sh" "\$env_file"\n/,
	);
});
