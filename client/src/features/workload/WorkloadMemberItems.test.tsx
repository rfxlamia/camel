import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkloadItem } from "./workloadTypes";

const mocks = vi.hoisted(() => ({ listMemberItems: vi.fn() }));
vi.mock("./workloadApi", () => ({
	workloadApi: { listMemberItems: mocks.listMemberItems },
}));

import { WorkloadMemberItems } from "./WorkloadMemberItems";

const ITEMS: WorkloadItem[] = [
	{
		id: 11,
		key: "RW-3",
		source: "tracker",
		title: "Ship login",
		projectId: 7,
		projectName: "Mobile app",
		status: { name: "Doing", inProgress: true },
		priority: "High",
		dueDate: "2026-12-15",
	},
	{
		id: 12,
		key: "RW-4",
		source: "board",
		title: "Fix header",
		projectId: null,
		projectName: null,
		status: { name: "Todo", inProgress: false },
		priority: null,
		dueDate: null,
	},
];

function renderItems() {
	return render(
		<MemoryRouter>
			<WorkloadMemberItems id="panel" workspaceId={5} userId={1} />
		</MemoryRouter>,
	);
}

describe("WorkloadMemberItems", () => {
	beforeEach(() => mocks.listMemberItems.mockReset());
	afterEach(cleanup);

	it("lists each open item with its details and a link to open it", async () => {
		mocks.listMemberItems.mockResolvedValue({ items: ITEMS });
		renderItems();
		expect(screen.getByRole("status").textContent).toContain("Loading");
		const login = await screen.findByRole("link", { name: "Ship login" });
		expect(mocks.listMemberItems).toHaveBeenCalledWith(5, 1);
		expect(login.getAttribute("href")).toBe("/tracker/RW-3");
		expect(login.className).toContain("any-pointer-coarse:min-h-11");

		const [first, second] = within(screen.getByRole("list")).getAllByRole(
			"listitem",
		);
		for (const text of ["RW-3", "Mobile app", "Doing", "High", "Dec 15"]) {
			expect(within(first).getByText(text)).toBeTruthy();
		}
		expect(
			within(second)
				.getByRole("link", { name: "Fix header" })
				.getAttribute("href"),
		).toBe("/board/card/12");
		for (const text of ["RW-4", "Board", "Todo"]) {
			expect(within(second).getByText(text)).toBeTruthy();
		}
		expect(within(second).queryByText(/Dec/)).toBeNull();
	});

	it("encodes tracker keys in the link", async () => {
		mocks.listMemberItems.mockResolvedValue({
			items: [{ ...ITEMS[0], key: "R&D-1" }],
		});
		renderItems();
		const link = await screen.findByRole("link", { name: "Ship login" });
		expect(link.getAttribute("href")).toBe("/tracker/R%26D-1");
	});

	it("says so when the member has no open items", async () => {
		mocks.listMemberItems.mockResolvedValue({ items: [] });
		renderItems();
		expect(await screen.findByText("No open items")).toBeTruthy();
	});

	it("shows a calm error when the request fails", async () => {
		mocks.listMemberItems.mockRejectedValueOnce(new Error("offline"));
		renderItems();
		expect((await screen.findByRole("alert")).textContent).toContain(
			"Couldn't load these items",
		);
	});
});
