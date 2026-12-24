// server/src/db/tracker-migration.test.ts
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const schemaSql = readFileSync(
	new URL("./schema.sql", import.meta.url),
	"utf8",
);

describe("tracker migration schema", () => {
	it("finalizes card status nullability only after additive DDL, slot seed, and null-only backfills", () => {
		const ddlIndex = schemaSql.indexOf(
			"-- Board/tracker vocabulary unification (T2)",
		);
		const slotSeedIndex = schemaSql.indexOf("-- T2 slot seed/update");
		const statusBackfillIndex = schemaSql.indexOf(
			"-- board-tracker unify backfill",
		);
		const keyBackfillIndex = schemaSql.indexOf(
			"DO $board_tracker_key_backfill$",
		);
		const notNullIndex = schemaSql.indexOf(
			"ALTER TABLE cards ALTER COLUMN status_id SET NOT NULL",
		);

		expect(ddlIndex).toBeGreaterThan(-1);
		expect(slotSeedIndex).toBeGreaterThan(ddlIndex);
		expect(statusBackfillIndex).toBeGreaterThan(slotSeedIndex);
		expect(keyBackfillIndex).toBeGreaterThan(statusBackfillIndex);
		expect(notNullIndex).toBeGreaterThan(keyBackfillIndex);
		expect(schemaSql.slice(notNullIndex - 300, notNullIndex + 200)).toMatch(
			/is_nullable\s*=\s*'YES'/,
		);
	});

	it("declares tracker vocabulary and the workspace counter, never the legacy item tables", () => {
		expect(schemaSql).toContain(
			"CREATE TABLE IF NOT EXISTS tracker_vocabularies",
		);
		for (const legacy of [
			"tracker_items",
			"tracker_item_labels",
			"tracker_item_assignees",
			"tracker_events",
		]) {
			expect(schemaSql).not.toContain(`CREATE TABLE IF NOT EXISTS ${legacy}`);
			expect(schemaSql).not.toMatch(
				new RegExp(`(ALTER TABLE|UPDATE|INSERT INTO)\\s+${legacy}\\b`),
			);
		}
		expect(schemaSql).toMatch(
			/ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS tracker_key_counter/,
		);
		expect(schemaSql).toMatch(/tracker_vocabularies[\s\S]*kind/s);
		expect(schemaSql).toMatch(/tracker_vocabularies[\s\S]*position/s);
	});

	it("seeds default vocabulary for existing workspaces idempotently", () => {
		expect(schemaSql).toMatch(/INSERT INTO tracker_vocabularies/i);
		const statusNames = ["Backlog", "Todo", "In Progress", "Done", "Canceled"];
		for (const name of statusNames) {
			expect(schemaSql).toContain(name);
		}
		for (const name of ["High", "Medium", "Low"]) {
			expect(schemaSql).toContain(name);
		}
		for (const name of ["Feature", "Bug", "Maintain"]) {
			expect(schemaSql).toContain(name);
		}
		expect(schemaSql).toMatch(/ON CONFLICT|WHERE NOT EXISTS/i);
	});

	it("keeps tracker vocabulary slots distinct from category semantics", () => {
		expect(schemaSql).toMatch(
			/ALTER TABLE tracker_vocabularies ADD COLUMN IF NOT EXISTS slot TEXT/,
		);
		expect(schemaSql).toMatch(/slot\s+IN\s*\(\s*'backlog'/);
		expect(schemaSql).toMatch(/slot\s+IN[\s\S]*'canceled'/);
		const categoryBlock = schemaSql.slice(
			schemaSql.indexOf("-- tracker: category backfill"),
			schemaSql.indexOf("-- Commit Focus:"),
		);
		expect(categoryBlock).toContain("SET category = 'canceled'");
		expect(categoryBlock).not.toMatch(/slot\s*=/);
	});
});

describe("project, phase and item scheduling columns", () => {
	it("declares tracker_projects and tracker_phases with the required shape", () => {
		expect(schemaSql).toMatch(/CREATE TABLE IF NOT EXISTS tracker_projects/);
		expect(schemaSql).toMatch(/CREATE TABLE IF NOT EXISTS tracker_phases/);
		expect(schemaSql).toMatch(
			/tracker_projects[\s\S]*?position\s+DOUBLE PRECISION/,
		);
		expect(schemaSql).toMatch(
			/tracker_projects[\s\S]*?deleted_at\s+TIMESTAMPTZ/,
		);
		expect(schemaSql).toMatch(
			/tracker_phases[\s\S]*?project_id\s+INTEGER NOT NULL REFERENCES tracker_projects/,
		);
		expect(schemaSql).toMatch(
			/ALTER TABLE tracker_projects ADD COLUMN IF NOT EXISTS icon TEXT;/,
		);
		for (const column of ["sprints_enabled", "time_estimates_enabled"]) {
			expect(schemaSql).toContain(
				`ALTER TABLE tracker_projects ADD COLUMN IF NOT EXISTS ${column} BOOLEAN NOT NULL DEFAULT false;`,
			);
		}
	});

	it("declares project managers after the tables they reference", () => {
		const managers = schemaSql.indexOf(
			"CREATE TABLE IF NOT EXISTS tracker_project_managers",
		);
		for (const table of ["workspace_members", "tracker_projects"]) {
			const referenced = schemaSql.indexOf(
				`CREATE TABLE IF NOT EXISTS ${table}`,
			);
			expect(referenced).toBeGreaterThan(-1);
			expect(managers).toBeGreaterThan(referenced);
		}
	});

	it("declares task dependencies after the tables they reference", () => {
		const dependencies = schemaSql.indexOf(
			"CREATE TABLE IF NOT EXISTS tracker_dependencies",
		);
		for (const table of ["cards", "tracker_projects"]) {
			expect(dependencies).toBeGreaterThan(
				schemaSql.indexOf(`CREATE TABLE IF NOT EXISTS ${table}`),
			);
		}
	});

	it("adds a nullable category column to tracker_vocabularies", () => {
		expect(schemaSql).toMatch(
			/ALTER TABLE tracker_vocabularies ADD COLUMN IF NOT EXISTS category TEXT/,
		);
	});

	it("guards the category backfill with WHERE ... IS NULL", () => {
		const categoryBackfill = schemaSql.match(
			/-- tracker: category backfill[\s\S]{0,600}?UPDATE tracker_vocabularies[\s\S]{0,600}?category[\s\S]{0,300}?;/,
		)?.[0];
		expect(categoryBackfill).toBeTruthy();
		expect(categoryBackfill).toMatch(/WHERE[\s\S]*category IS NULL/);
	});

	it("maps every seeded status name to its category and catches the rest as backlog", () => {
		expect(schemaSql).toMatch(/Backlog[\s\S]{0,120}'backlog'/);
		expect(schemaSql).toMatch(/Todo[\s\S]{0,120}'backlog'/);
		expect(schemaSql).toMatch(/In Progress[\s\S]{0,120}'started'/);
		expect(schemaSql).toMatch(/Done[\s\S]{0,120}'completed'/);
		expect(schemaSql).toMatch(/Canceled[\s\S]{0,120}'canceled'/);
		// A grandfathered, never-listed status still gets categorised.
		expect(schemaSql).toMatch(
			/category\s*=\s*'backlog'[\s\S]{0,200}WHERE category IS NULL/,
		);
	});

	it("positions the category backfill after the retroactive vocabulary seed block", () => {
		const seedIndex = schemaSql.indexOf("INSERT INTO tracker_vocabularies");
		const categoryBackfillIndex = schemaSql.indexOf(
			"-- tracker: category backfill",
		);
		expect(seedIndex).toBeGreaterThan(-1);
		expect(categoryBackfillIndex).toBeGreaterThan(seedIndex);
	});

	it("scopes the project-name and phase-name partial unique indexes to live rows", () => {
		expect(schemaSql).toMatch(
			/CREATE UNIQUE INDEX IF NOT EXISTS[\s\S]{0,80}ON tracker_projects[\s\S]{0,80}lower\(name\)[\s\S]{0,80}WHERE deleted_at IS NULL/,
		);
		expect(schemaSql).toMatch(
			/CREATE UNIQUE INDEX IF NOT EXISTS[\s\S]{0,80}ON tracker_phases[\s\S]{0,80}lower\(name\)[\s\S]{0,80}WHERE deleted_at IS NULL/,
		);
	});

	it("never backfills or approximates completed_at", () => {
		expect(schemaSql).not.toMatch(/completed_at\s*=\s*updated_at/);
		expect(schemaSql).not.toMatch(
			/UPDATE cards[^;]*completed_at\s*=\s*now\(\)/,
		);
	});
});
