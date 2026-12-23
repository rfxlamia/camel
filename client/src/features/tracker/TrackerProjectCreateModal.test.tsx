import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);

import { apiMock } from "../../shared/apiMock.test-support";
import TrackerProjectCreateModal from "./TrackerProjectCreateModal";

const { createTrackerProject } = apiMock;

function renderModal() {
	const props = { onClose: vi.fn(), onCreated: vi.fn() };
	render(<TrackerProjectCreateModal workspaceId={7} {...props} />);
	return props;
}

beforeEach(() => {
	createTrackerProject.mockReset();
	createTrackerProject.mockResolvedValue({ id: 1 });
});

afterEach(cleanup);

describe("TrackerProjectCreateModal icon", () => {
	it("creates a project with the chosen icon", async () => {
		const props = renderModal();
		fireEvent.change(screen.getByLabelText("Project name"), {
			target: { value: "Launch" },
		});
		fireEvent.click(screen.getByRole("button", { name: /Icon/ }));
		fireEvent.click(await screen.findByRole("button", { name: "rocket" }));
		await waitFor(() =>
			expect(screen.queryByLabelText("Search icons")).toBeNull(),
		);
		fireEvent.click(screen.getByRole("button", { name: "Create project" }));

		await waitFor(() =>
			expect(createTrackerProject).toHaveBeenCalledWith(7, {
				name: "Launch",
				icon: "rocket",
			}),
		);
		expect(props.onCreated).toHaveBeenCalled();
	});

	it("omits the icon when none is chosen", async () => {
		renderModal();
		fireEvent.change(screen.getByLabelText("Project name"), {
			target: { value: "Plain" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Create project" }));
		await waitFor(() =>
			expect(createTrackerProject).toHaveBeenCalledWith(7, { name: "Plain" }),
		);
	});

	it("closes the open picker on Escape before closing the modal", async () => {
		const props = renderModal();
		const trigger = screen.getByRole("button", { name: /Icon/ });
		fireEvent.click(trigger);
		const search = await screen.findByLabelText("Search icons");
		expect(trigger.getAttribute("aria-expanded")).toBe("true");

		fireEvent.keyDown(search, { key: "Escape" });
		await waitFor(() =>
			expect(screen.queryByLabelText("Search icons")).toBeNull(),
		);
		expect(props.onClose).not.toHaveBeenCalled();
		expect(document.activeElement).toBe(trigger);

		fireEvent.keyDown(document, { key: "Escape" });
		expect(props.onClose).toHaveBeenCalled();
	});

	it("does not submit the form when Enter is pressed in the icon search", async () => {
		renderModal();
		fireEvent.change(screen.getByLabelText("Project name"), {
			target: { value: "Launch" },
		});
		fireEvent.click(screen.getByRole("button", { name: /Icon/ }));
		const search = await screen.findByLabelText("Search icons");
		fireEvent.keyDown(search, { key: "Enter" });
		expect(createTrackerProject).not.toHaveBeenCalled();
	});
});

describe("TrackerProjectCreateModal submit", () => {
	const submit = () => {
		fireEvent.change(screen.getByLabelText("Project name"), {
			target: { value: "Launch" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Create project" }));
	};
	const dismissals = [
		() => fireEvent.click(screen.getByRole("button", { name: "Cancel" })),
		() => fireEvent.click(screen.getByRole("button", { name: "Close" })),
		() => fireEvent.keyDown(document, { key: "Escape" }),
		() =>
			fireEvent.mouseDown(
				screen.getByTestId("tracker-project-create-backdrop"),
			),
	];

	it("cannot be dismissed while creating, then hands over the project", async () => {
		let finish!: (project: { id: number }) => void;
		createTrackerProject.mockReturnValueOnce(
			new Promise((resolve) => {
				finish = resolve;
			}),
		);
		const props = renderModal();
		submit();
		for (const dismiss of dismissals) dismiss();
		expect(props.onClose).not.toHaveBeenCalled();

		finish({ id: 9 });
		await waitFor(() => expect(props.onClose).toHaveBeenCalledTimes(1));
		expect(props.onCreated).toHaveBeenCalledWith({ id: 9 });
		expect(createTrackerProject).toHaveBeenCalledTimes(1);
	});

	it("can be dismissed again after a failure", async () => {
		createTrackerProject.mockRejectedValueOnce(new Error("offline"));
		const props = renderModal();
		submit();
		await screen.findByRole("alert");
		expect(props.onCreated).not.toHaveBeenCalled();
		for (const dismiss of dismissals) dismiss();
		expect(props.onClose).toHaveBeenCalledTimes(4);
	});
});
