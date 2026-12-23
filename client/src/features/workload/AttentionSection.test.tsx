import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkAttention, WorkloadItem } from "./workloadTypes";

const mocks = vi.hoisted(() => ({ getAttention: vi.fn() }));
vi.mock("./workloadApi", () => ({
	workloadApi: { getAttention: mocks.getAttention },
}));

import { AttentionSection } from "./AttentionSection";

function item(id: number, overrides: Partial<WorkloadItem> = {}): WorkloadItem {
	return {
		id,
		key: `RW-${id}`,
		source: "board",
		title: `Task ${id}`,
		projectId: null,
		projectName: null,
		status: { name: "Doing", inProgress: true },
		priority: null,
		dueDate: "2026-12-09",
		...overrides,
	};
}

const TWO: WorkAttention = {
	overdue: [item(1), item(2, { source: "tracker" })],
};
const NONE: WorkAttention = { overdue: [] };

function ui(refreshKey = 0) {
	return (
		<MemoryRouter>
			<AttentionSection workspaceId={5} refreshKey={refreshKey} />
		</MemoryRouter>
	);
}

const overdueButton = () => screen.findByRole("button", { name: /Overdue/ });

describe("AttentionSection", () => {
	beforeEach(() => mocks.getAttention.mockReset());
	afterEach(cleanup);

	it("opens exactly the items behind the overdue count", async () => {
		mocks.getAttention.mockResolvedValue(TWO);
		render(ui());
		expect(screen.getByRole("status").textContent).toContain("Loading");
		const button = await overdueButton();
		expect(mocks.getAttention).toHaveBeenCalledWith(5);
		expect(button.textContent).toContain("2");
		expect(button.getAttribute("aria-expanded")).toBe("false");
		expect(screen.queryByRole("list")).toBeNull();

		fireEvent.click(button);
		expect(button.getAttribute("aria-expanded")).toBe("true");
		const list = screen.getByRole("list", { name: "Overdue items" });
		expect(button.getAttribute("aria-controls")).toBe(list.closest("[id]")?.id);
		expect(within(list).getAllByRole("listitem")).toHaveLength(2);
		expect(
			within(list)
				.getAllByRole("link")
				.map((link) => link.getAttribute("href")),
		).toEqual(["/board/card/1", "/tracker/RW-2"]);

		fireEvent.click(button);
		expect(screen.queryByRole("list")).toBeNull();
	});

	it("shows a zero count with nothing to open", async () => {
		mocks.getAttention.mockResolvedValue(NONE);
		render(ui());
		expect(await screen.findByText("Overdue")).toBeTruthy();
		expect(screen.getByText("0")).toBeTruthy();
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("replaces the count with an error and recovers on Retry", async () => {
		mocks.getAttention.mockRejectedValueOnce(new Error("down"));
		render(ui());
		expect((await screen.findByRole("alert")).textContent).toContain(
			"Couldn't load",
		);
		expect(screen.queryByText("Overdue")).toBeNull();

		mocks.getAttention.mockResolvedValueOnce(TWO);
		const retry = screen.getByRole("button", { name: "Retry" });
		retry.focus();
		fireEvent.click(retry);
		await overdueButton();
		expect(screen.queryByRole("alert")).toBeNull();
		expect(document.activeElement).toBe(
			screen.getByRole("region", { name: "Needs attention" }),
		);
	});

	it("keeps the open list while refetching, then shows the new items", async () => {
		mocks.getAttention.mockResolvedValueOnce(TWO);
		const view = render(ui());
		fireEvent.click(await overdueButton());

		let resolve: (value: WorkAttention) => void = () => {};
		mocks.getAttention.mockReturnValueOnce(
			new Promise((done) => {
				resolve = done;
			}),
		);
		view.rerender(ui(1));
		expect(screen.getAllByRole("listitem")).toHaveLength(2);
		await act(async () => resolve({ overdue: [item(3)] }));
		expect(screen.getAllByRole("listitem")).toHaveLength(1);
		expect((await overdueButton()).textContent).toContain("1");
	});

	it("replaces the count with an error when a refetch fails", async () => {
		mocks.getAttention.mockResolvedValueOnce(TWO);
		const view = render(ui());
		await overdueButton();
		mocks.getAttention.mockRejectedValueOnce(new Error("down"));
		view.rerender(ui(1));
		expect(await screen.findByRole("alert")).toBeTruthy();
		expect(screen.queryByText("Overdue")).toBeNull();
	});

	it("closes the list and keeps focus in the section when the count drops to 0", async () => {
		mocks.getAttention.mockResolvedValueOnce(TWO);
		const view = render(ui());
		const button = await overdueButton();
		button.focus();
		fireEvent.click(button);
		mocks.getAttention.mockResolvedValueOnce(NONE);
		view.rerender(ui(1));
		await screen.findByText("0");
		expect(screen.queryByRole("list")).toBeNull();
		expect(document.activeElement).toBe(
			screen.getByRole("region", { name: "Needs attention" }),
		);
		mocks.getAttention.mockResolvedValueOnce(TWO);
		view.rerender(ui(2));
		expect((await overdueButton()).getAttribute("aria-expanded")).toBe("false");
	});

	it("ignores a response that a newer request replaced", async () => {
		let resolveOld: (value: WorkAttention) => void = () => {};
		mocks.getAttention.mockReturnValueOnce(
			new Promise((done) => {
				resolveOld = done;
			}),
		);
		const view = render(ui());
		mocks.getAttention.mockResolvedValueOnce(NONE);
		view.rerender(ui(1));
		await screen.findByText("0");
		await act(async () => resolveOld(TWO));
		expect(screen.getByText("0")).toBeTruthy();
		expect(screen.queryByRole("button")).toBeNull();
	});
});
