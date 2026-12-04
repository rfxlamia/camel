import { describe, expect, it } from "vitest";
import { ApiError } from "../../api";
import { classifyNewTaskError } from "./myWorkNewTaskErrors";

describe("classifyNewTaskError", () => {
	it("maps 409 WIP to a columnId field error", () => {
		const message = "WIP limit reached for this column";
		expect(classifyNewTaskError(new ApiError(message, 409))).toEqual({
			kind: "wip",
			field: "columnId",
			message,
		});
	});

	it("maps plain 400 without fieldErrors to non-retryable validation", () => {
		const outcome = classifyNewTaskError(
			new ApiError("Title is required", 400),
		);
		expect(outcome).toEqual({
			kind: "validation",
			message: "Title is required",
		});
		expect(outcome).not.toHaveProperty("retryable");
	});

	it("maps 400 with fieldErrors to fields", () => {
		const fieldErrors = { phaseId: "Phase is no longer available" };
		expect(
			classifyNewTaskError(
				new ApiError(
					"Validation failed",
					400,
					undefined,
					undefined,
					fieldErrors,
				),
			),
		).toEqual({ kind: "fields", fieldErrors });
	});

	it("keeps a columnId field error under the fields kind", () => {
		const fieldErrors = {
			columnId: "column signable assignee must be a member of the workspace",
		} as never;
		expect(
			classifyNewTaskError(
				new ApiError(
					"Validation failed",
					400,
					undefined,
					undefined,
					fieldErrors,
				),
			),
		).toEqual({ kind: "fields", fieldErrors });
	});

	it("maps 404 column not found to columnMissing", () => {
		expect(
			classifyNewTaskError(new ApiError("column not found", 404)),
		).toMatchObject({ kind: "columnMissing" });
	});

	it("maps 404 Not found to notFound, never an access-lost kind", () => {
		const result = classifyNewTaskError(new ApiError("Not found", 404));
		expect(result.kind).toBe("notFound");
		expect(result.kind).not.toMatch(/access|lost/i);
	});

	it("maps TypeError, status 0 and 5xx to retryable network", () => {
		for (const error of [
			new TypeError("Failed to fetch"),
			new ApiError("offline", 0),
			new ApiError("boom", 503),
			"weird",
			null,
		]) {
			expect(classifyNewTaskError(error)).toMatchObject({
				kind: "network",
				retryable: true,
			});
		}
	});

	it("maps 401 to session", () => {
		expect(
			classifyNewTaskError(new ApiError("Unauthorized", 401)),
		).toMatchObject({ kind: "session" });
	});
});
