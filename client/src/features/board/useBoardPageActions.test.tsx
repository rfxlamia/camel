import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const deleteColumn = vi.fn();
const createCard = vi.fn();
const updateColumn = vi.fn();
vi.mock("../../api", () => ({
	api: {
		createCard: (...args: unknown[]) => createCard(...args),
		updateColumn: (...args: unknown[]) => updateColumn(...args),
		deleteColumn: (...args: unknown[]) => deleteColumn(...args),
	},
	ApiError: class ApiError extends Error {
		status: number;
		constructor(message: string, status: number) {
			super(message);
			this.status = status;
		}
	},
}));

import { ApiError } from "../../api";
import { useBoardPageActions } from "./useBoardPageActions";

const cancelScheduledRefresh = vi.fn();
const refresh = vi.fn().mockResolvedValue(undefined);
const showToast = vi.fn();

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	refresh.mockResolvedValue(undefined);
});

function renderActions(projectId?: number, epicId?: number) {
	return renderHook(() =>
		useBoardPageActions({
			activeWorkspaceId: 7,
			board: { cancelScheduledRefresh, refresh } as never,
			showToast,
			projectId,
			epicId,
		}),
	);
}

async function addCardFailingWith(error: unknown) {
	createCard.mockRejectedValue(error);
	const { result } = renderActions();
	let caught: unknown;
	await act(async () => {
		caught = await result.current
			.onAddCard({ columnId: 4, title: "Stale" } as never)
			.catch((e) => e);
	});
	return caught;
}

describe("useBoardPageActions onDeleteColumn contract", () => {
	it("resolves and shows the success toast when the deletion succeeds", async () => {
		deleteColumn.mockResolvedValue(undefined);
		const { result } = renderActions();

		await act(async () => {
			await result.current.onDeleteColumn(12);
		});

		expect(deleteColumn).toHaveBeenCalledWith(7, 12);
		expect(showToast).toHaveBeenCalledTimes(1);
		expect(showToast).toHaveBeenCalledWith("Column deleted", "success");
	});

	it("rejects and shows only the error toast when the deletion fails", async () => {
		const failure = new Error("409");
		deleteColumn.mockRejectedValue(failure);
		const { result } = renderActions();

		let caught: unknown;
		await act(async () => {
			caught = await result.current.onDeleteColumn(12).catch((e) => e);
		});

		// The dialog needs to observe the failure: the promise must reject.
		expect(caught).toBe(failure);
		expect(showToast).toHaveBeenCalledTimes(1);
		expect(showToast).toHaveBeenCalledWith(
			"Couldn't delete the column. Try again.",
			"error",
		);
		expect(refresh).not.toHaveBeenCalled();
	});

	it("resolves with a warning (not an error) when the deletion succeeds but the refresh fails", async () => {
		deleteColumn.mockResolvedValue(undefined);
		refresh
			.mockRejectedValueOnce(new Error("network"))
			.mockResolvedValue(undefined);
		const { result } = renderActions();

		await act(async () => {
			await result.current.onDeleteColumn(12);
		});

		// Success toast for the deletion, then a warning for the refresh —
		// and never the "Couldn't delete" error toast.
		expect(showToast).toHaveBeenCalledWith("Column deleted", "success");
		expect(showToast).toHaveBeenCalledWith(
			"Column deleted, but the board couldn't refresh — retrying in the background.",
			"warning",
		);
		expect(showToast).not.toHaveBeenCalledWith(
			"Couldn't delete the column. Try again.",
			"error",
		);
		// One background retry refresh was scheduled.
		expect(refresh).toHaveBeenCalledTimes(2);
	});
});

describe("useBoardPageActions with a Done Epic (#475)", () => {
	const reason = "This task's Epic is Done. Reopen the Epic first.";
	const refusal = () =>
		Object.assign(new ApiError(reason, 409), { code: "epic_done" });

	it("shows why a column cannot be changed or deleted", async () => {
		updateColumn.mockRejectedValue(refusal());
		deleteColumn.mockRejectedValue(refusal());
		const { result } = renderActions();
		await act(() => result.current.onUpdateColumn(12, { isDone: false }));
		await act(() => result.current.onDeleteColumn(12).catch(() => {}));
		expect(showToast.mock.calls).toEqual([
			[reason, "error"],
			[reason, "error"],
		]);
	});
});

describe("useBoardPageActions onAddCard 409 feedback (#426)", () => {
	it("passes stale Backlog assignment to the composer without a network toast", async () => {
		const failure = Object.assign(new ApiError("Invalid fields", 400), {
			fieldErrors: {
				columnId: "column signable assignee must be a member of this workspace",
			},
		});
		expect(await addCardFailingWith(failure)).toBe(failure);
		expect(showToast).not.toHaveBeenCalled();
		expect(refresh).not.toHaveBeenCalled();
	});

	it("shows the missing Backlog response instead of a WIP warning", async () => {
		const failure = new ApiError("No Backlog column is configured", 409);
		const caught = await addCardFailingWith(failure);

		expect(caught).toBe(failure);
		expect(showToast).toHaveBeenCalledTimes(1);
		expect(showToast).toHaveBeenCalledWith(
			"No Backlog column is configured",
			"warning",
		);
		// Submit cancelled any scheduled refresh, so the 409 runs one (#440).
		expect(refresh).toHaveBeenCalledTimes(1);
	});

	it("asks to retry when the Backlog changed during create (#420)", async () => {
		const failure = new ApiError("The Backlog column changed. Try again.", 409);
		const caught = await addCardFailingWith(failure);

		expect(caught).toBe(failure);
		expect(showToast).toHaveBeenCalledTimes(1);
		expect(showToast).toHaveBeenCalledWith(
			"The Backlog column changed. Try again.",
			"warning",
		);
		expect(refresh).toHaveBeenCalledTimes(1);
	});

	it("keeps the WIP warning for a WIP 409", async () => {
		const failure = new ApiError("WIP limit reached for Backlog", 409);
		const caught = await addCardFailingWith(failure);

		expect(caught).toBe(failure);
		expect(showToast).toHaveBeenCalledTimes(1);
		expect(showToast).toHaveBeenCalledWith(
			"WIP limit reached — finish something first.",
			"warning",
		);
		expect(refresh).toHaveBeenCalledTimes(1);
	});
});

describe("useBoardPageActions onAddCard field errors (#461)", () => {
	const connectionToast = [
		"Couldn't add the card. Check your connection and try again.",
		"error",
	] as const;

	it("passes a priority field error to the composer without a network toast", async () => {
		const failure = Object.assign(
			new ApiError("Some card fields are invalid", 400),
			{
				fieldErrors: {
					priorityId: "priority must belong to this workspace",
				},
			},
		);
		expect(await addCardFailingWith(failure)).toBe(failure);
		expect(showToast).not.toHaveBeenCalled();
		expect(refresh).not.toHaveBeenCalled();
	});

	it("connection-toasts a due date the composer cannot show", async () => {
		const failure = Object.assign(
			new ApiError("Some card fields are invalid", 400),
			{
				fieldErrors: {
					dueDate: "due date is not a valid calendar date",
				},
			},
		);
		expect(await addCardFailingWith(failure)).toBe(failure);
		expect(showToast).toHaveBeenCalledTimes(1);
		expect(showToast).toHaveBeenCalledWith(...connectionToast);
		expect(refresh).not.toHaveBeenCalled();
	});

	it("connection-toasts a 400 that has no field errors", async () => {
		const failure = new ApiError("Some card fields are invalid", 400);
		expect(await addCardFailingWith(failure)).toBe(failure);
		expect(showToast).toHaveBeenCalledTimes(1);
		expect(showToast).toHaveBeenCalledWith(...connectionToast);
		expect(refresh).not.toHaveBeenCalled();
	});

	it("connection-toasts a network failure and does not refresh", async () => {
		const failure = new Error("Failed to fetch");
		expect(await addCardFailingWith(failure)).toBe(failure);
		expect(showToast).toHaveBeenCalledTimes(1);
		expect(showToast).toHaveBeenCalledWith(...connectionToast);
		expect(refresh).not.toHaveBeenCalled();
	});
});

describe("useBoardPageActions on a project Board (#480)", () => {
	async function sentProject(projectId?: number, picked?: number) {
		createCard.mockResolvedValue({ id: 1 });
		const { result } = renderActions(projectId);
		await act(async () => {
			await result.current.onAddCard({
				columnId: 4,
				title: "New",
				...(picked === undefined ? {} : { projectId: picked }),
			});
		});
		return createCard.mock.calls[0]?.[1];
	}

	it("puts a new task in the Board's project", async () => {
		expect(await sentProject(5)).toEqual({
			columnId: 4,
			title: "New",
			projectId: 5,
		});
	});

	it("keeps a project picked in the composer", async () => {
		expect(await sentProject(5, 6)).toMatchObject({ projectId: 6 });
	});

	it("adds no project on workspace Tasks", async () => {
		expect(await sentProject()).toEqual({ columnId: 4, title: "New" });
	});

	describe("filtered by an Epic (#475)", () => {
		async function sentEpic(picked?: number) {
			createCard.mockResolvedValue({ id: 1 });
			const { result } = renderActions(5, 40);
			await act(async () => {
				await result.current.onAddCard({
					columnId: 4,
					title: "New",
					...(picked === undefined ? {} : { projectId: picked }),
				});
			});
			return createCard.mock.calls[0]?.[1];
		}

		it("puts a new task in the Epic", async () => {
			expect(await sentEpic()).toMatchObject({ projectId: 5, epicId: 40 });
		});

		it("also when the composer picks the Board's own project", async () => {
			expect(await sentEpic(5)).toMatchObject({ projectId: 5, epicId: 40 });
		});

		it("not when the composer picks another project", async () => {
			expect(await sentEpic(6)).not.toHaveProperty("epicId");
		});

		it("says why the server refuses the Epic", async () => {
			createCard.mockRejectedValue(
				Object.assign(new ApiError("Validation failed", 400), {
					fieldErrors: { epicId: "This Epic is Done." },
				}),
			);
			const { result } = renderActions(5, 40);
			await act(async () => {
				await result.current
					.onAddCard({ columnId: 4, title: "New" })
					.catch(() => {});
			});
			expect(showToast).toHaveBeenCalledWith("This Epic is Done.", "error");
		});
	});
});
