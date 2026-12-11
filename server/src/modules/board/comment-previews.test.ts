import { describe, expect, it, vi } from "vitest";
import type { DBExecutor } from "../../db/kysely.js";
import { loadRecentCommentsForCards } from "./comment-previews.js";

describe("loadRecentCommentsForCards", () => {
	it("issues no query for a board without cards", async () => {
		const executeQuery = vi.fn();
		const dbExec = {
			getExecutor: () => ({ executeQuery }),
		} as unknown as DBExecutor;

		const result = await loadRecentCommentsForCards(dbExec, 7, []);

		expect(result.size).toBe(0);
		expect(executeQuery).not.toHaveBeenCalled();
	});
});
