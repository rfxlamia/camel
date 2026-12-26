import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { apiMock } from "../../shared/apiMock.test-support";
import { ProjectActivity } from "./ProjectActivity";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);

const ship = {
	id: 1,
	type: "tracker_item_updated",
	cardId: 4,
	cardTitle: "Ship",
	actor: { username: "ada", displayName: "Ada" },
	createdAt: "2026-06-03T00:00:00.000Z",
};

const renamed = {
	id: 2,
	type: "tracker_project_updated",
	cardId: null,
	cardTitle: null,
	actor: null,
	createdAt: "2026-06-03T00:00:00.000Z",
};

afterEach(() => {
	cleanup();
	apiMock.getProjectActivity.mockReset();
});

describe("ProjectActivity", () => {
	it("lists events in the returned order, with a title or the raw type", async () => {
		apiMock.getProjectActivity.mockResolvedValue({
			events: [renamed, ship],
		});
		render(<ProjectActivity workspaceId={7} projectId={4} />);

		const rows = await screen.findAllByRole("listitem");
		expect(rows.map((row) => row.textContent)).toEqual([
			expect.stringContaining("tracker_project_updated"),
			expect.stringContaining("Ship"),
		]);
		expect(rows[0]?.textContent).not.toContain("Ship");
		expect(rows[1]?.textContent).toContain("Ada");
		expect(rows[1]?.textContent).toContain("Ship");
		expect(rows[1]?.textContent).not.toContain("tracker_item_updated");
		expect(
			screen.getByRole("region", { name: "Activity" }).textContent,
		).not.toMatch(/health|rollup|burndown|baseline/i);
	});

	it("shows No activity yet when the list is empty", async () => {
		apiMock.getProjectActivity.mockResolvedValue({ events: [] });
		render(<ProjectActivity workspaceId={7} projectId={4} />);
		expect(
			await screen.findByRole("region", { name: "Activity" }),
		).toBeTruthy();
		expect(screen.getByText("No activity yet.")).toBeTruthy();
	});

	it("does not show the empty state while the request is pending", () => {
		apiMock.getProjectActivity.mockReturnValue(new Promise(() => {}));
		render(<ProjectActivity workspaceId={7} projectId={4} />);
		expect(apiMock.getProjectActivity).toHaveBeenCalledWith(7, 4);
		expect(screen.queryByText("No activity yet.")).toBeNull();
		expect(screen.queryByText("Couldn't load activity.")).toBeNull();
	});

	it("shows Couldn't load activity when the request fails", async () => {
		apiMock.getProjectActivity.mockRejectedValue(new Error("offline"));
		render(<ProjectActivity workspaceId={7} projectId={4} />);
		expect(await screen.findByText("Couldn't load activity.")).toBeTruthy();
		expect(screen.queryByText("No activity yet.")).toBeNull();
	});

	it("does not load when workspaceId is null", () => {
		render(<ProjectActivity workspaceId={null} projectId={4} />);
		expect(apiMock.getProjectActivity).not.toHaveBeenCalled();
		expect(screen.queryByText("No activity yet.")).toBeNull();
	});

	it("ignores a response that arrives after the project changes", async () => {
		let finishFirst: (value: { events: (typeof ship)[] }) => void = () => {};
		apiMock.getProjectActivity.mockImplementation(
			(_workspaceId: number, projectId: number) => {
				if (projectId === 1) {
					return new Promise((resolve) => {
						finishFirst = resolve;
					});
				}
				return Promise.resolve({ events: [] });
			},
		);
		const view = render(<ProjectActivity workspaceId={7} projectId={1} />);
		view.rerender(<ProjectActivity workspaceId={7} projectId={2} />);
		expect(await screen.findByText("No activity yet.")).toBeTruthy();
		await act(async () => {
			finishFirst({ events: [ship] });
		});
		expect(screen.queryByText("Ship")).toBeNull();
		expect(screen.queryByText("Ada")).toBeNull();
	});
});
