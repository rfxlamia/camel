import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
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
	aging: [],
	overdue: [item(1), item(2, { source: "tracker" })],
};
const NONE: WorkAttention = { aging: [], overdue: [] };

function ui(refreshKey = 0) {
	return (
		<MemoryRouter>
			<AttentionSection workspaceId={5} refreshKey={refreshKey} />
		</MemoryRouter>
	);
}

const waitForZeros = () =>
	waitFor(() => expect(screen.getAllByText("0")).toHaveLength(2));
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
		).toEqual(["/?task=RW-1", "/?task=RW-2"]);

		fireEvent.click(button);
		expect(screen.queryByRole("list")).toBeNull();
	});

	it("opens each count's own items independently", async () => {
		mocks.getAttention.mockResolvedValue({
			aging: [item(7), item(8), item(9)],
			overdue: [item(1), item(9)],
		});
		render(ui());
		const overdue = await overdueButton();
		const aging = screen.getByRole("button", { name: /Aging/ });
		expect(aging.textContent).toContain("3");
		fireEvent.click(aging);
		expect(overdue.getAttribute("aria-expanded")).toBe("false");
		fireEvent.click(overdue);
		const titles = (name: string) =>
			within(screen.getByRole("list", { name }))
				.getAllByRole("link")
				.map((link) => link.textContent);
		expect(titles("Aging items")).toEqual(["Task 7", "Task 8", "Task 9"]);
		expect(titles("Overdue items")).toEqual(["Task 1", "Task 9"]);
		expect(aging.getAttribute("aria-controls")).not.toBe(
			overdue.getAttribute("aria-controls"),
		);
	});

	it("keeps focus and the other list when one count drops to 0", async () => {
		mocks.getAttention.mockResolvedValueOnce({ ...TWO, aging: [item(7)] });
		const view = render(ui());
		fireEvent.click(await overdueButton());
		screen.getByRole("button", { name: /Aging/ }).focus();
		mocks.getAttention.mockResolvedValueOnce(TWO);
		view.rerender(ui(1));
		await screen.findByText("0");
		expect(screen.queryByRole("button", { name: /Aging/ })).toBeNull();
		expect(screen.getByRole("list", { name: "Overdue items" })).toBeTruthy();
		expect(document.activeElement).toBe(
			screen.getByRole("region", { name: "Needs attention" }),
		);
	});

	it("shows zero counts with nothing to open", async () => {
		mocks.getAttention.mockResolvedValue(NONE);
		render(ui());
		expect(await screen.findByText("Overdue")).toBeTruthy();
		expect(screen.getAllByText("0")).toHaveLength(2);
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
		await act(async () => resolve({ aging: [], overdue: [item(3)] }));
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
		await waitForZeros();
		expect(screen.queryByRole("list")).toBeNull();
		expect(document.activeElement).toBe(
			screen.getByRole("region", { name: "Needs attention" }),
		);
		mocks.getAttention.mockResolvedValueOnce(TWO);
		view.rerender(ui(2));
		expect((await overdueButton()).getAttribute("aria-expanded")).toBe("false");
	});

	it("has focus back in the section as soon as the new counts show", async () => {
		mocks.getAttention.mockResolvedValueOnce(TWO);
		const view = render(ui());
		(await overdueButton()).focus();
		const section = screen.getByRole("region", { name: "Needs attention" });
		// Runs right after the commit, before any passive effect.
		let focused: Element | null = null;
		const observer = new MutationObserver(() => {
			if (!screen.queryByRole("button")) focused ??= document.activeElement;
		});
		observer.observe(section, { childList: true, subtree: true });
		mocks.getAttention.mockResolvedValueOnce(NONE);
		view.rerender(ui(1));
		await waitForZeros();
		observer.disconnect();
		expect(focused).toBe(section);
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
		await waitForZeros();
		await act(async () => resolveOld(TWO));
		expect(screen.getAllByText("0")).toHaveLength(2);
		expect(screen.queryByRole("button")).toBeNull();
	});
});
