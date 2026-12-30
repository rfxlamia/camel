import { describe, expect, it } from "vitest";
import { listMyWorkRows } from "./my-work-data-source-list.js";
import { buildSearchPattern, escapeIlikePattern } from "./my-work-query.js";
import {
	ALICE,
	ATLAS,
	capturedDb,
	isWorkRowsQuery,
} from "./my-work-test-support.js";

describe("My Work search patterns", () => {
	it("escapes ILIKE metacharacters for literal matching", () => {
		expect(escapeIlikePattern("50%")).toBe("50\\%");
		expect(buildSearchPattern("50%")).toBe("%50\\%%");
	});
});

describe("My Work board search boundary", () => {
	it("applies the All-scope query to board rows without a tracker shadow lookup", async () => {
		const { executor, queries } = capturedDb();
		await listMyWorkRows(executor, {
			userId: ALICE.id,
			source: "board",
			workspaceIds: [ATLAS.id],
			scope: "all",
			q: "board-only-term",
			limit: 10,
		});

		const listings = queries.filter((entry) => isWorkRowsQuery(entry.sql));
		expect(listings).toHaveLength(1);
		const [boardQuery] = listings;
		expect(boardQuery?.sql).toContain('"c"."column_id" is not null');
		expect(boardQuery).toBeDefined();
		expect(boardQuery?.sql).not.toContain("tracker_item");
		expect(boardQuery?.sql).not.toContain("shadow_ti");
		expect(boardQuery?.sql).toContain('"c"."title"');
		expect(boardQuery?.parameters).toContain("%board-only-term%");
		await executor.destroy();
	});
});
