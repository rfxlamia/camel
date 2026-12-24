// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ApiError } from "../../shared/apiRequest";
import { projectSaveError, refusalReason } from "./projectSaveError";

const say = (err: unknown) => projectSaveError(err, "Failed.", "Conflict.");

describe("why a project was not saved", () => {
	it("names a running sprint instead of a conflict", () => {
		const running = new ApiError("End it first.", 409, "sprint_running");
		expect(refusalReason(running)).toBe("End it first.");
		expect(say(running)).toBe("End it first.");
	});

	it("keeps a conflict and a missing right apart", () => {
		const stale = new ApiError("stale", 409, "version_conflict");
		expect(refusalReason(stale)).toBeNull();
		expect(say(stale)).toBe("Conflict.");
		expect(refusalReason(new ApiError("Managers only.", 403))).toBe(
			"Managers only.",
		);
		expect(refusalReason(new TypeError("fetch failed"))).toBeNull();
	});
});
