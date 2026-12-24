import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TrackerPhaseCompleteDialog } from "./TrackerPhaseCompleteDialog";
import {
	openTaskCount,
	TrackerPhaseCompletion,
} from "./TrackerPhaseCompletion";
import { lateDays, lateText } from "./trackerPhaseSchedule";
import type { TrackerPhase, WorkItem } from "./trackerTypes";
import { PhaseChangeError } from "./useTrackerPhaseCompletion";

const phase = (patch: Partial<TrackerPhase> = {}) =>
	({
		id: 4,
		name: "Build",
		startDate: "2026-12-01",
		endDate: "2026-12-10",
		completedOn: null,
		completionReason: null,
		version: 2,
		...patch,
	}) as TrackerPhase;
const task = (category: string, id = 1) =>
	({ id, status: { category } }) as unknown as WorkItem;

beforeEach(() => {
	HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
		this.setAttribute("open", "");
	};
	HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
		this.removeAttribute("open");
	};
});
afterEach(cleanup);

describe("lateDays", () => {
	it("counts whole days after the planned end, and nothing otherwise", () => {
		expect(lateDays(phase({ completedOn: "2026-12-14" }))).toBe(4);
		expect(lateDays(phase({ completedOn: "2026-12-10" }))).toBe(0);
		expect(lateDays(phase({ completedOn: "2026-12-02" }))).toBe(0);
		expect(lateDays(phase({ endDate: null, completedOn: "2026-12-14" }))).toBe(
			0,
		);
		expect(lateDays(phase())).toBe(0);
		expect(lateText(1)).toBe("1 day late");
		expect(lateText(4)).toBe("4 days late");
	});
});

describe("openTaskCount", () => {
	it("counts Tasks that are neither done nor canceled", () => {
		expect(
			openTaskCount([
				task("completed"),
				task("started", 2),
				task("canceled", 3),
			]),
		).toBe(1);
		expect(openTaskCount([])).toBe(0);
	});
});

describe("TrackerPhaseCompletion strip", () => {
	const renderStrip = (
		p: TrackerPhase,
		items: WorkItem[],
		canManage = true,
		onReopen = vi.fn().mockResolvedValue(undefined),
	) => {
		const onComplete = vi.fn();
		render(
			<TrackerPhaseCompletion
				phase={p}
				allItems={items}
				canManage={canManage}
				onComplete={onComplete}
				onReopen={onReopen}
			/>,
		);
		return { onComplete, onReopen };
	};

	it("offers completion only once the work is done, and only opens the dialog", () => {
		const done = renderStrip(phase(), [task("completed"), task("canceled", 2)]);
		fireEvent.click(screen.getByRole("button", { name: "Complete phase" }));
		expect(done.onComplete).toHaveBeenCalledTimes(1);
		expect(screen.getByText("All tasks in this phase are done.")).toBeTruthy();
	});

	it("offers nothing with open work, no tasks, or to a non-manager", () => {
		renderStrip(phase(), [task("completed"), task("started", 2)]);
		expect(screen.queryByRole("button", { name: "Complete phase" })).toBeNull();
		cleanup();
		renderStrip(phase(), []);
		expect(screen.queryByRole("button", { name: "Complete phase" })).toBeNull();
		cleanup();
		renderStrip(phase(), [task("completed")], false);
		expect(screen.queryByRole("button", { name: "Complete phase" })).toBeNull();
	});

	it("shows the actual date, how late, and the reason, and lets a manager reopen", async () => {
		const { onReopen } = renderStrip(
			phase({ completedOn: "2026-12-14", completionReason: "Scope moved on" }),
			[],
		);
		expect(screen.getByText(/Completed Dec 14/)).toBeTruthy();
		expect(screen.getByText("Completed 4 days late")).toBeTruthy();
		expect(screen.getByText("Reason: Scope moved on")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Reopen" }));
		await waitFor(() => expect(onReopen).toHaveBeenCalledTimes(1));
	});

	it("says nothing of lateness on time, and gives a non-manager no button", () => {
		renderStrip(phase({ completedOn: "2026-12-09" }), [], false);
		expect(screen.getByText(/Completed Dec 9/)).toBeTruthy();
		expect(screen.queryByText(/late/)).toBeNull();
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("shows why a reopen failed and keeps the button", async () => {
		renderStrip(
			phase({ completedOn: "2026-12-14" }),
			[],
			true,
			vi.fn().mockRejectedValue(new PhaseChangeError("This phase changed.")),
		);
		fireEvent.click(screen.getByRole("button", { name: "Reopen" }));
		expect((await screen.findByRole("alert")).textContent).toBe(
			"This phase changed.",
		);
	});

	it("moves focus to the strip when the phase becomes completed", () => {
		function Host() {
			const [p, setP] = useState(phase());
			return (
				<>
					<button
						type="button"
						onClick={() => setP(phase({ completedOn: "2026-12-09" }))}
					>
						finish
					</button>
					<TrackerPhaseCompletion
						phase={p}
						allItems={[task("completed")]}
						canManage
						onComplete={() => {}}
						onReopen={async () => {}}
					/>
				</>
			);
		}
		render(<Host />);
		fireEvent.click(screen.getByRole("button", { name: "finish" }));
		expect(document.activeElement?.textContent).toContain("Completed Dec 9");
	});
});

describe("TrackerPhaseCompleteDialog", () => {
	const open = (
		openTasks: number,
		onConfirm = vi.fn().mockResolvedValue(undefined),
	) => {
		const onClose = vi.fn();
		render(
			<TrackerPhaseCompleteDialog
				phase={phase()}
				openTasks={openTasks}
				onConfirm={onConfirm}
				onClose={onClose}
			/>,
		);
		return { onConfirm, onClose };
	};
	const confirm = () =>
		fireEvent.click(screen.getByRole("button", { name: "Complete phase" }));

	it("needs a confirm, and no reason when nothing is open", async () => {
		const { onConfirm, onClose } = open(0);
		expect(screen.queryByLabelText(/Reason/)).toBeNull();
		expect(onConfirm).not.toHaveBeenCalled();
		confirm();
		await waitFor(() => expect(onClose).toHaveBeenCalled());
		expect(onConfirm).toHaveBeenCalledWith(undefined);
	});

	it("warns about open tasks and holds the confirm until there is a reason", async () => {
		const { onConfirm, onClose } = open(2);
		expect(screen.getByText(/This phase has 2 open tasks/)).toBeTruthy();
		confirm();
		expect(onConfirm).not.toHaveBeenCalled();
		fireEvent.change(screen.getByLabelText(/Reason/), {
			target: { value: "   " },
		});
		confirm();
		expect(onConfirm).not.toHaveBeenCalled();
		fireEvent.change(screen.getByLabelText(/Reason/), {
			target: { value: "  Scope moved on  " },
		});
		confirm();
		await waitFor(() => expect(onClose).toHaveBeenCalled());
		expect(onConfirm).toHaveBeenCalledWith("Scope moved on");
	});

	it("shows the server's message and asks for a reason it wants", async () => {
		const { onClose } = open(
			0,
			vi.fn().mockRejectedValue(
				new PhaseChangeError("This phase has 1 open task.", {
					needsReason: true,
				}),
			),
		);
		confirm();
		expect((await screen.findByRole("alert")).textContent).toContain(
			"1 open task",
		);
		expect(screen.getByLabelText(/Reason/)).toBeTruthy();
		expect(onClose).not.toHaveBeenCalled();
	});
});
