// @vitest-environment node
import { expect, it } from "vitest";
import { ApiError } from "../../api";
import { deleteRefusal } from "./boardErrors";

it("repeats why the server rejected or refused a deletion", () => {
	const said = "moveToId is not a Task of this project.";
	expect(deleteRefusal(new ApiError(said, 400))).toBe(said);
	expect(
		deleteRefusal(new ApiError("Delete them first.", 409, "task_has_subtasks")),
	).toBe("Delete them first.");
});

it("has no sentence for any other failure", () => {
	expect(
		deleteRefusal(new ApiError("Stale.", 409, "version_conflict")),
	).toBeNull();
	expect(deleteRefusal(new ApiError("Broke.", 500))).toBeNull();
	expect(deleteRefusal(new Error("offline"))).toBeNull();
});
