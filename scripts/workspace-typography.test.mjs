import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// #253 AC16: workspace text in rem, never below 12px.
const src = fileURLToPath(new URL("../client/src/", import.meta.url));

const DIRS = [
	"features/tracker",
	"features/my-work",
	"features/messages",
	"features/notifications",
	"features/starred",
	"layout/sidebar",
	"shared/gantt",
];
const FILES = [
	"features/board/DashboardKpiCard.tsx",
	"features/board/DashboardTrendCharts.tsx",
	"features/board/DashboardView.tsx",
	"features/board/dashboardMetrics.ts",
	"pages/MyWorkPage.tsx",
	"pages/DashboardPage.tsx",
	"layout/TaskDetail.tsx",
	"layout/TaskDraftFields.tsx",
	"pages/TrackerProjectPage.tsx",
	"shared/atomClasses.ts",
	"shared/TrackerGlyphs.tsx",
	"shared/TaskFieldCommandPopover.tsx",
];
// Decorative initials: aria-hidden, the person's name is in the title.
const ALLOW = [
	{
		file: "shared/TrackerGlyphs.tsx",
		text: "font-semibold text-[9px] text-primary-700",
	},
];

const isSource = (name) => /\.(tsx?|mjs)$/.test(name) && !/\.test\./.test(name);

function walk(dir) {
	const out = [];
	for (const name of readdirSync(join(src, dir))) {
		const rel = `${dir}/${name}`;
		if (statSync(join(src, rel)).isDirectory()) out.push(...walk(rel));
		else if (isSource(name)) out.push(rel);
	}
	return out;
}

function guardedFiles() {
	const files = [];
	for (const dir of DIRS) {
		assert.ok(existsSync(join(src, dir)), `missing dir ${dir}`);
		const found = walk(dir);
		assert.ok(found.length > 0, `no source files in ${dir}`);
		files.push(...found);
	}
	for (const file of FILES) {
		assert.ok(existsSync(join(src, file)), `missing file ${file}`);
		files.push(file);
	}
	return files;
}

const PX_CLASS = /text-\[(?:length:)?-?[\d.]+px\]/g;
const REM_CLASS = /text-\[(?:length:)?([\d.]+)rem\]/g;
const NUMERIC_FONT_SIZE = /fontSize:\s*(?:[\d.]+\b|["'`][\d.]+px["'`])/g;

test("type tokens are rem and at least 12px / 14px", () => {
	const blocks = {
		"index.css": readFileSync(join(src, "index.css"), "utf8").split(
			"@theme {",
		)[1],
		"apple.css": readFileSync(join(src, "apple.css"), "utf8"),
	};
	for (const [name, css] of Object.entries(blocks)) {
		const tokens = [
			...css.matchAll(/--text-(xs|sm|base|md|lg|xl|2xl|3xl):\s*([^;]+);/g),
		];
		assert.equal(tokens.length >= 8, true, `${name}: tokens not found`);
		for (const [, size, value] of tokens.slice(0, 8)) {
			assert.match(
				value.trim(),
				/^[\d.]+rem$/,
				`${name} --text-${size}: ${value}`,
			);
		}
		const get = (s) => Number.parseFloat(tokens.find((t) => t[1] === s)[2]);
		assert.ok(get("xs") >= 0.75, `${name} --text-xs below 12px`);
		assert.ok(get("sm") >= 0.875, `${name} --text-sm below 14px`);
	}
});

test("workspace surfaces use no px or sub-12px font sizes", () => {
	const problems = [];
	for (const file of guardedFiles()) {
		let text = readFileSync(join(src, file), "utf8");
		for (const allow of ALLOW.filter((a) => a.file === file)) {
			assert.equal(
				text.split(allow.text).length - 1,
				1,
				`allowlist stale: ${file}`,
			);
			text = text.replace(allow.text, "");
		}
		for (const m of text.matchAll(PX_CLASS)) problems.push(`${file}: ${m[0]}`);
		for (const m of text.matchAll(REM_CLASS))
			if (Number.parseFloat(m[1]) < 0.75) problems.push(`${file}: ${m[0]}`);
		for (const m of text.matchAll(NUMERIC_FONT_SIZE))
			problems.push(`${file}: ${m[0]}`);
	}
	for (const allow of ALLOW)
		assert.ok(
			FILES.includes(allow.file) ||
				DIRS.some((d) => allow.file.startsWith(`${d}/`)),
			`allowlist outside guard: ${allow.file}`,
		);
	assert.deepEqual(problems, []);
});

// Buttons and links that act or navigate read at 14px (text-sm).
const ACTIONS = [
	// Mark done on My Work rows
	{
		file: "features/my-work/MyWorkDoneActionView.tsx",
		anchor: "min-h-8 min-w-11 items-center",
	},
	// Kanban / Agent mode switch (desktop and touch sizes)
	{ file: "layout/sidebar/ModeSwitcher.tsx", anchor: "const size =" },
	// Tracker group filter buttons
	{
		file: "features/tracker/TrackerItemsList.tsx",
		anchor: "flex min-h-11 min-w-0 cursor-pointer",
	},
	// Workspace invite Accept / Decline
	{
		file: "layout/sidebar/WorkspaceSwitcher.tsx",
		anchor: "flex-1 bg-action px-2 py-1",
	},
	{
		file: "layout/sidebar/WorkspaceSwitcher.tsx",
		anchor: "flex-1 rounded-pill border border-separator",
	},
	// Switch workspace Cancel / Switch
	{
		file: "layout/sidebar/WorkspaceSwitchConfirmation.tsx",
		anchor: "flex-1 rounded-pill px-2.5 py-1.5",
	},
	{
		file: "layout/sidebar/WorkspaceSwitchConfirmation.tsx",
		anchor: "flex-1 bg-action px-2.5 py-1.5",
	},
	// Sign out Cancel / Sign out
	{
		file: "layout/sidebar/SignOutPopover.tsx",
		anchor: "flex-1 rounded-pill px-2.5 py-1.5",
	},
	{
		file: "layout/sidebar/SignOutPopover.tsx",
		anchor: "flex-1 bg-error-500 px-2.5 py-1.5",
	},
	// View all projects
	{
		file: "layout/sidebar/SidebarProjects.tsx",
		anchor: "mt-0.5 block rounded-md px-2.5 py-1.5",
	},
	// Nudge "Not now"
	{
		file: "features/my-work/MyWorkNudgeCard.tsx",
		anchor: "mt-2 font-medium text-muted hover:text-body",
	},
];

test("workspace actions and nav are at least 14px", () => {
	const problems = [];
	for (const { file, anchor } of ACTIONS) {
		const lines = readFileSync(join(src, file), "utf8").split("\n");
		const hits = lines.filter((line) => line.includes(anchor));
		assert.equal(
			hits.length,
			1,
			`${file}: anchor "${anchor}" found ${hits.length}x`,
		);
		if (!/\btext-sm\b/.test(hits[0]) || /\btext-xs\b/.test(hits[0]))
			problems.push(`${file}: ${anchor}`);
	}
	assert.deepEqual(problems, []);
});
