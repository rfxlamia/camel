// client/src/components/tracker/TrackerCreateModal.test.tsx — jsdom.
// No jest-dom in this repo (no setupFiles): use toBeTruthy / queryBy.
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

const preview = vi.hoisted(() => vi.fn());
vi.mock("../workload/workloadApi", () => ({
	workloadApi: { previewAssignment: preview },
}));

import { ApiError } from "../../api";
import { apiMock } from "../../shared/apiMock.test-support";
import {
	makeEpic,
	makePhase,
	makeProject,
	releaseProject,
} from "../../shared/trackerFixtures.test-support";
import type { TrackerProject, TrackerVocabulary } from "../../types";
import TrackerCreateModal from "./TrackerCreateModal";

const {
	listTrackerVocabularies,
	getWorkspaceMembers,
	listTrackerProjects,
	createWorkItem,
} = apiMock;

const statuses: TrackerVocabulary[] = [
	{ id: 1, kind: "status", name: "Backlog", position: 1024, colour: "#eee" },
	{ id: 2, kind: "status", name: "Todo", position: 2048, colour: "#eee" },
	{
		id: 3,
		kind: "status",
		name: "In Progress",
		position: 3072,
		colour: "#eee",
	},
];
const priorities: TrackerVocabulary[] = [
	{ id: 10, kind: "priority", name: "High", position: 1024, colour: "#eee" },
	{ id: 11, kind: "priority", name: "Low", position: 2048, colour: "#eee" },
];

const projectA = releaseProject;

const projectB = makeProject({ id: 2, name: "Rilis v3", position: 2048 });

const phaseBuild = makePhase({ id: 19, projectId: 3, name: "Build" });

const projectWeb = makeProject({
	id: 3,
	name: "Web",
	position: 3072,
	phases: [phaseBuild],
});

function renderModal() {
	const onClose = vi.fn();
	const onCreated = vi.fn();
	render(
		<TrackerCreateModal
			workspaceId={7}
			statuses={statuses}
			priorities={priorities}
			onClose={onClose}
			onCreated={onCreated}
		/>,
	);
	return { onClose, onCreated };
}

function getTitleInput() {
	return screen.getByRole("combobox", {
		name: "Item title",
	}) as HTMLTextAreaElement;
}

beforeEach(() => {
	preview.mockResolvedValue({ members: [{ userId: 5, mark: "unavailable" }] });
	listTrackerVocabularies.mockResolvedValue([
		{ id: 20, kind: "label", name: "Bug", position: 1024, colour: "#fdd" },
	]);
	getWorkspaceMembers.mockResolvedValue({
		members: [
			{
				userId: 5,
				username: "rina",
				displayName: "Rina Putri",
				role: "member",
			},
		],
	});
	listTrackerProjects.mockResolvedValue([projectA, projectB, projectWeb]);
	createWorkItem.mockResolvedValue({ id: 99, key: "CAM-1" });
	apiMock.listTrackerEpics.mockImplementation(async (_ws, projectId) => ({
		epics: projectId === 1 ? [makeEpic({ id: 40, title: "Checkout" })] : [],
	}));
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("TrackerCreateModal", () => {
	it("marks a member without room in the assignee picker (#414)", async () => {
		renderModal();
		fireEvent.click(await screen.findByRole("button", { name: /Assignee/ }));
		const option = await screen.findByRole("option", { name: /Rina/ });
		await waitFor(() => expect(option.textContent).toContain("Unavailable"));
		fireEvent.click(option);
		expect(option.getAttribute("aria-selected")).toBe("true");
	});

	it("focuses the title field on open, traps tab, and restores the opener on close", () => {
		const opener = document.createElement("button");
		opener.type = "button";
		opener.textContent = "New item";
		document.body.appendChild(opener);
		opener.focus();

		const { unmount } = render(
			<TrackerCreateModal
				workspaceId={7}
				statuses={statuses}
				priorities={priorities}
				onClose={vi.fn()}
				onCreated={vi.fn()}
			/>,
		);

		const title = getTitleInput();
		expect(document.activeElement).toBe(title);

		const dialog = screen.getByRole("dialog");
		const focusable = Array.from(
			dialog.querySelectorAll<HTMLElement>(
				"button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])",
			),
		);
		const first = focusable[0]!;
		const last = focusable.at(-1)!;

		last.focus();
		fireEvent.keyDown(document, { key: "Tab" });
		expect(document.activeElement).toBe(first);

		first.focus();
		fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
		expect(document.activeElement).toBe(last);

		unmount();
		expect(document.activeElement).toBe(opener);
		opener.remove();
	});

	it("keeps the tab trap when a chip picker is open", async () => {
		renderModal();
		fireEvent.click(await screen.findByText("Priority"));
		expect(screen.getByRole("listbox")).toBeTruthy();

		const dialog = screen.getByRole("dialog");
		const focusable = Array.from(
			dialog.querySelectorAll<HTMLElement>(
				"button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])",
			),
		);
		const first = focusable[0]!;
		const last = focusable.at(-1)!;

		last.focus();
		fireEvent.keyDown(document, { key: "Tab" });
		expect(document.activeElement).toBe(first);

		first.focus();
		fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
		expect(document.activeElement).toBe(last);
	});

	it("shows automatic Backlog without status controls", () => {
		renderModal();
		expect(screen.getByText("Backlog")).toBeTruthy();
		expect(
			screen.queryByRole("button", { name: /status|backlog/i }),
		).toBeNull();
	});
	it.each([
		"No Backlog column is configured",
		"WIP limit reached for Backlog",
	])("keeps the draft on %s", async (message) => {
		createWorkItem.mockRejectedValueOnce(new ApiError(message, 409));
		renderModal();
		fireEvent.change(getTitleInput(), { target: { value: "Saved draft" } });
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
		expect(await screen.findByText(message)).toBeTruthy();
		expect(getTitleInput().value).toBe("Saved draft");
		expect(createWorkItem.mock.calls[0][1]).not.toHaveProperty("statusId");
	});
	it("keeps the popover open while toggling labels", async () => {
		renderModal();
		fireEvent.click(await screen.findByText("Labels"));
		fireEvent.click(await screen.findByRole("option", { name: /Bug/ }));
		expect(screen.getByRole("listbox")).toBeTruthy();
	});

	it("submits the chosen properties and closes", async () => {
		const { onClose, onCreated } = renderModal();
		fireEvent.change(getTitleInput(), {
			target: { value: "  Fix login redirect  " },
		});
		fireEvent.click(await screen.findByText("Priority"));
		fireEvent.click(await screen.findByRole("option", { name: /High/ }));
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));

		await waitFor(() => expect(createWorkItem).toHaveBeenCalled());
		expect(createWorkItem).toHaveBeenCalledWith(7, {
			title: "Fix login redirect",
			priorityId: 10,
		});
		await waitFor(() => expect(onClose).toHaveBeenCalled());
		expect(onCreated).toHaveBeenCalled();
	});

	it("stays open and clears the draft when Create more is on", async () => {
		const { onClose } = renderModal();
		fireEvent.click(screen.getByRole("switch", { name: /Create more/ }));
		const title = getTitleInput() as HTMLTextAreaElement;
		fireEvent.change(title, { target: { value: "Second item" } });
		fireEvent.click(await screen.findByText("Priority"));
		fireEvent.click(await screen.findByRole("option", { name: /High/ }));
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));

		await waitFor(() => expect(createWorkItem).toHaveBeenCalled());
		await waitFor(() => expect(getTitleInput().value).toBe(""));
		expect(screen.queryByText("High")).toBeNull();
		expect(onClose).not.toHaveBeenCalled();

		fireEvent.change(getTitleInput(), { target: { value: "Third item" } });
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
		await waitFor(() => expect(createWorkItem).toHaveBeenCalledTimes(2));
		expect(createWorkItem).toHaveBeenLastCalledWith(7, {
			title: "Third item",
			priorityId: null,
		});
	});

	it("shows an error and stays open when create fails", async () => {
		createWorkItem.mockRejectedValueOnce(new Error("network"));
		renderModal();
		fireEvent.change(getTitleInput(), {
			target: { value: "Broken create" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));

		expect(
			await screen.findByText("Could not create the item. Try again."),
		).toBeTruthy();
		expect(getTitleInput()).toBeTruthy();
	});

	it("shows a load error when catalog requests fail", async () => {
		listTrackerProjects.mockRejectedValueOnce(new Error("network"));
		renderModal();
		expect(
			await screen.findByText(
				"Could not load labels, members, or projects. Try again.",
			),
		).toBeTruthy();
		expect(screen.queryByText("Project")).toBeNull();
	});

	it("does not set a load error after unmount", async () => {
		let rejectProjects: (error: Error) => void = () => {};
		listTrackerProjects.mockImplementationOnce(
			() =>
				new Promise<TrackerProject[]>((_, reject) => {
					rejectProjects = reject;
				}),
		);
		const { unmount } = render(
			<TrackerCreateModal
				workspaceId={7}
				statuses={statuses}
				priorities={priorities}
				onClose={vi.fn()}
				onCreated={vi.fn()}
			/>,
		);
		unmount();
		rejectProjects(new Error("network"));
		await Promise.resolve();
		expect(
			screen.queryByText(
				"Could not load labels, members, or projects. Try again.",
			),
		).toBeNull();
	});

	it("closes the picker after create more resets the draft", async () => {
		renderModal();
		fireEvent.click(screen.getByRole("switch", { name: /Create more/ }));
		fireEvent.change(getTitleInput(), {
			target: { value: "With open picker" },
		});
		fireEvent.click(await screen.findByText("Labels"));
		expect(screen.getByRole("listbox")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));

		await waitFor(() => expect(createWorkItem).toHaveBeenCalled());
		await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
	});

	it("closes the picker on a backdrop press before closing the modal", async () => {
		const { onClose } = renderModal();
		fireEvent.click(await screen.findByText("Priority"));
		const backdrop = screen.getByTestId("tracker-create-backdrop");
		fireEvent.mouseDown(backdrop);
		fireEvent.click(backdrop);
		expect(screen.queryByRole("listbox")).toBeNull();
		expect(onClose).not.toHaveBeenCalled();

		fireEvent.mouseDown(backdrop);
		expect(onClose).toHaveBeenCalled();
	});

	it("closes the picker on Escape before closing the modal", async () => {
		const { onClose } = renderModal();
		fireEvent.click(await screen.findByText("Priority"));
		const search = screen.getByRole("combobox", { name: "Set priority to…" });
		fireEvent.keyDown(search, { key: "Escape" });
		expect(screen.queryByRole("listbox")).toBeNull();
		expect(onClose).not.toHaveBeenCalled();

		fireEvent.keyDown(document, { key: "Escape" });
		expect(onClose).toHaveBeenCalled();
	});
});

describe("TrackerCreateModal project assignment", () => {
	it("submits projectId and phaseId when both are chosen", async () => {
		renderModal();
		fireEvent.change(getTitleInput(), {
			target: { value: "Ship the release" },
		});
		fireEvent.click(await screen.findByText("Project"));
		fireEvent.click(await screen.findByRole("option", { name: /Rilis v2/ }));
		fireEvent.click(await screen.findByText("Phase"));
		fireEvent.click(await screen.findByRole("option", { name: /Persiapan/ }));
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
		await waitFor(() =>
			expect(createWorkItem).toHaveBeenCalledWith(7, {
				title: "Ship the release",
				priorityId: null,
				projectId: 1,
				phaseId: 9,
			}),
		);
	});

	it("submits without projectId or phaseId when both are left unset", async () => {
		renderModal();
		fireEvent.change(getTitleInput(), {
			target: { value: "Unassigned task" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
		await waitFor(() => expect(createWorkItem).toHaveBeenCalled());
		const [, body] = createWorkItem.mock.calls[0] as [
			number,
			Record<string, unknown>,
		];
		expect(body).not.toHaveProperty("projectId");
		expect(body).not.toHaveProperty("phaseId");
	});

	it("clears the phase when the project changes", async () => {
		renderModal();
		fireEvent.click(await screen.findByText("Project"));
		fireEvent.click(await screen.findByRole("option", { name: /Rilis v2/ }));
		fireEvent.click(await screen.findByText("Phase"));
		fireEvent.click(await screen.findByRole("option", { name: /Persiapan/ }));
		expect(screen.getByRole("button", { name: "Persiapan" })).toBeTruthy();

		fireEvent.click(screen.getByRole("button", { name: "Rilis v2" }));
		fireEvent.click(await screen.findByRole("option", { name: /Rilis v3/ }));
		expect(screen.queryByRole("button", { name: "Persiapan" })).toBeNull();
	});

	it("keeps project and phase on create more reset", async () => {
		renderModal();
		fireEvent.click(screen.getByRole("switch", { name: /Create more/ }));
		fireEvent.change(getTitleInput(), {
			target: { value: "In project" },
		});
		fireEvent.click(await screen.findByText("Project"));
		fireEvent.click(await screen.findByRole("option", { name: /Rilis v2/ }));
		fireEvent.click(await screen.findByText("Phase"));
		fireEvent.click(await screen.findByRole("option", { name: /Persiapan/ }));
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));

		await waitFor(() => expect(createWorkItem).toHaveBeenCalled());
		await waitFor(() => expect(getTitleInput().value).toBe(""));
		expect(screen.getByRole("button", { name: "Persiapan" })).toBeTruthy();
		expect(screen.getByRole("button", { name: "Rilis v2" })).toBeTruthy();
	});

	it("surfaces the server's 400 for an invalid project inline", async () => {
		createWorkItem.mockRejectedValueOnce(
			new ApiError("Phase does not belong to this project.", 400),
		);
		renderModal();
		fireEvent.change(getTitleInput(), {
			target: { value: "Bad assignment" },
		});
		fireEvent.click(await screen.findByText("Project"));
		fireEvent.click(await screen.findByRole("option", { name: /Rilis v2/ }));
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
		expect(
			await screen.findByText("Phase does not belong to this project."),
		).toBeTruthy();
		expect(getTitleInput()).toBeTruthy();
	});

	it("hides project pickers when the workspace has no projects", async () => {
		listTrackerProjects.mockResolvedValueOnce([]);
		renderModal();
		await screen.findByText("Priority");
		expect(screen.queryByText("Project")).toBeNull();
		expect(screen.queryByText("Phase")).toBeNull();
	});
});

describe("TrackerCreateModal tag integration", () => {
	it("Preserve Tracker Enter shortcuts", async () => {
		renderModal();
		const title = getTitleInput();
		fireEvent.change(title, { target: { value: "Shortcut title" } });

		fireEvent.keyDown(title, { key: "Enter" });
		expect(createWorkItem).not.toHaveBeenCalled();

		cleanup();
		vi.clearAllMocks();
		renderModal();
		const title2 = getTitleInput();
		fireEvent.change(title2, { target: { value: "Cmd submit" } });
		fireEvent.keyDown(title2, { key: "Enter", metaKey: true });
		await waitFor(() => expect(createWorkItem).toHaveBeenCalledTimes(1));

		cleanup();
		vi.clearAllMocks();
		renderModal();
		const title3 = getTitleInput();
		fireEvent.change(title3, { target: { value: "Ctrl submit" } });
		fireEvent.keyDown(title3, { key: "Enter", ctrlKey: true });
		await waitFor(() => expect(createWorkItem).toHaveBeenCalledTimes(1));
	});

	it("Close nested layers in order", async () => {
		const { onClose } = renderModal();
		const title = getTitleInput();
		fireEvent.change(title, { target: { value: "Layered @pri" } });
		fireEvent.keyDown(title, { key: "Enter" });
		expect(
			await screen.findByRole("listbox", { name: /Priority options/ }),
		).toBeTruthy();

		fireEvent.keyDown(document, { key: "Escape" });
		expect(screen.getByRole("listbox", { name: "Task fields" })).toBeTruthy();
		expect(onClose).not.toHaveBeenCalled();

		fireEvent.keyDown(document, { key: "Escape" });
		expect(screen.queryByRole("listbox")).toBeNull();
		expect(onClose).not.toHaveBeenCalled();

		fireEvent.keyDown(document, { key: "Escape" });
		expect(onClose).toHaveBeenCalled();
	});

	it("Recover from a deleted locked context", async () => {
		createWorkItem.mockRejectedValueOnce(
			new ApiError(
				"Project must belong to this workspace.",
				400,
				undefined,
				undefined,
				{
					projectId: "project must belong to this workspace",
				},
			),
		);
		render(
			<TrackerCreateModal
				workspaceId={7}
				statuses={statuses}
				priorities={priorities}
				defaultProjectId={1}
				defaultPhaseId={9}
				onClose={vi.fn()}
				onCreated={vi.fn()}
			/>,
		);
		await screen.findByText("Priority");
		const title = getTitleInput();
		fireEvent.change(title, { target: { value: "Stale lock task" } });
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));

		expect(
			await screen.findByText("Project must belong to this workspace."),
		).toBeTruthy();
		expect(getTitleInput().value).toBe("Stale lock task");
		await waitFor(() => expect(screen.getByText("Project")).toBeTruthy());
		expect(screen.getByText("Phase")).toBeTruthy();
	});

	it("Reset the Tracker draft selectively", async () => {
		renderModal();
		fireEvent.click(screen.getByRole("switch", { name: /Create more/ }));

		const title = getTitleInput();
		fireEvent.change(title, { target: { value: "Draft title" } });
		fireEvent.change(screen.getByLabelText("Description"), {
			target: { value: "Draft body" },
		});

		fireEvent.click(await screen.findByText("Project"));
		fireEvent.click(await screen.findByRole("option", { name: /Web/ }));
		fireEvent.click(await screen.findByText("Phase"));
		fireEvent.click(await screen.findByRole("option", { name: /Build/ }));

		fireEvent.click(await screen.findByText("Priority"));
		fireEvent.click(await screen.findByRole("option", { name: /High/ }));
		fireEvent.click(await screen.findByText("Assignee"));
		fireEvent.click(await screen.findByRole("option", { name: /Rina Putri/ }));
		fireEvent.click(await screen.findByText("Labels"));
		fireEvent.click(await screen.findByRole("option", { name: /Bug/ }));

		fireEvent.change(title, { target: { value: "Draft title @start" } });
		fireEvent.keyDown(title, { key: "Enter" });
		fireEvent.change(title, { target: { value: "Draft title @2026-09-10" } });
		fireEvent.keyDown(title, { key: "Enter" });

		fireEvent.change(title, { target: { value: "Draft title @end" } });
		fireEvent.keyDown(title, { key: "Enter" });
		fireEvent.change(title, { target: { value: "Draft title @2026-09-20" } });
		fireEvent.keyDown(title, { key: "Enter" });

		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
		await waitFor(() => expect(createWorkItem).toHaveBeenCalled());

		await waitFor(() => expect(getTitleInput().value).toBe(""));
		expect(
			(screen.getByLabelText("Description") as HTMLTextAreaElement).value,
		).toBe("");
		expect(screen.getByText("Backlog")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Web" })).toBeTruthy();
		expect(screen.getByRole("button", { name: "Build" })).toBeTruthy();
		expect(screen.queryByText("High")).toBeNull();
		expect(screen.queryByText(/Assignee:/)).toBeNull();
		expect(screen.queryByText(/Labels:/)).toBeNull();
		expect(screen.queryByText(/Start date:/)).toBeNull();
		expect(screen.queryByText(/End date:/)).toBeNull();
	});

	it("submits one complete synchronized Tracker payload", async () => {
		renderModal();
		const title = getTitleInput();
		fireEvent.change(title, { target: { value: "Full payload" } });
		fireEvent.change(screen.getByLabelText("Description"), {
			target: { value: "Details" },
		});

		fireEvent.click(await screen.findByText("Priority"));
		fireEvent.click(await screen.findByRole("option", { name: /High/ }));
		fireEvent.click(await screen.findByText("Assignee"));
		fireEvent.click(await screen.findByRole("option", { name: /Rina Putri/ }));
		fireEvent.click(await screen.findByText("Labels"));
		fireEvent.click(await screen.findByRole("option", { name: /Bug/ }));
		fireEvent.click(await screen.findByText("Project"));
		fireEvent.click(await screen.findByRole("option", { name: /Web/ }));
		fireEvent.click(await screen.findByText("Phase"));
		fireEvent.click(await screen.findByRole("option", { name: /Build/ }));

		fireEvent.change(title, { target: { value: "Full payload @start" } });
		fireEvent.keyDown(title, { key: "Enter" });
		fireEvent.change(title, { target: { value: "Full payload @2026-09-01" } });
		fireEvent.keyDown(title, { key: "Enter" });

		fireEvent.change(title, { target: { value: "Full payload @end" } });
		fireEvent.keyDown(title, { key: "Enter" });
		fireEvent.change(title, { target: { value: "Full payload @2026-09-30" } });
		fireEvent.keyDown(title, { key: "Enter" });

		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
		await waitFor(() => expect(createWorkItem).toHaveBeenCalled());
		expect(createWorkItem).toHaveBeenCalledWith(7, {
			title: "Full payload",
			description: "Details",
			priorityId: 10,
			assigneeIds: [5],
			labelIds: [20],
			projectId: 3,
			phaseId: 19,
			startDate: "2026-09-01",
			endDate: "2026-09-30",
		});
	});

	it("keeps the draft for a stale Backlog assignee and clears the alert on retry", async () => {
		createWorkItem
			.mockRejectedValueOnce(
				new ApiError("Invalid fields", 400, undefined, undefined, {
					columnId:
						"column signable assignee must be a member of this workspace",
				}),
			)
			.mockRejectedValueOnce(new ApiError("Full", 409));
		renderModal();
		fireEvent.change(getTitleInput(), { target: { value: "Release notes" } });
		const submit = screen.getByRole("button", { name: "Create item" });
		fireEvent.click(submit);
		expect((await screen.findByRole("alert")).textContent).toContain(
			"Choose a new automatic assignee for Backlog",
		);
		expect(getTitleInput().value).toBe("Release notes");
		fireEvent.click(submit);
		expect(await screen.findByText("Full")).toBeTruthy();
		expect(screen.queryByText(/Choose a new automatic assignee/)).toBeNull();
	});

	it("preserves Tracker draft for every submit failure class", async () => {
		createWorkItem
			.mockRejectedValueOnce(
				new ApiError(
					"Some task fields are invalid",
					400,
					undefined,
					undefined,
					{
						title: "Title is required",
						assigneeIds: "Assignee is no longer available",
						priorityId: "Priority is no longer available",
					},
				),
			)
			.mockRejectedValueOnce(new Error("network"))
			.mockRejectedValueOnce(new ApiError("Server error", 500));

		renderModal();
		const title = getTitleInput();
		fireEvent.change(title, { target: { value: "Failure draft" } });
		fireEvent.change(screen.getByLabelText("Description"), {
			target: { value: "Still here" },
		});
		fireEvent.click(await screen.findByText("Priority"));
		fireEvent.click(await screen.findByRole("option", { name: /High/ }));

		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
		expect(
			await screen.findByText("Some task fields are invalid"),
		).toBeTruthy();
		expect(title.value).toBe("Failure draft");
		expect(
			(screen.getByLabelText("Description") as HTMLTextAreaElement).value,
		).toBe("Still here");
		await waitFor(() =>
			expect(
				screen
					.getAllByRole("button", { name: /Priority:\s*High/ })[0]
					.getAttribute("data-invalid"),
			).toBe("true"),
		);
		await waitFor(() =>
			expect(
				document
					.querySelector("[data-field-error]")
					?.getAttribute("data-field-error"),
			).toBeTruthy(),
		);

		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
		expect(
			await screen.findByText("Could not create the item. Try again."),
		).toBeTruthy();
		expect(title.value).toBe("Failure draft");

		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
		expect(
			await screen.findByText("Could not create the item. Try again."),
		).toBeTruthy();
		expect(title.value).toBe("Failure draft");
	});

	it("blocks duplicate Tracker submission while pending", async () => {
		let resolveCreate: (value: unknown) => void = () => {};
		createWorkItem.mockImplementation(
			() =>
				new Promise((resolve) => {
					resolveCreate = resolve;
				}),
		);
		renderModal();
		const title = getTitleInput();
		fireEvent.change(title, { target: { value: "Pending once" } });
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
		fireEvent.keyDown(title, { key: "Enter", metaKey: true });
		expect(createWorkItem).toHaveBeenCalledTimes(1);
		resolveCreate({ id: 1, key: "CAM-2" });
		await waitFor(() => expect(createWorkItem).toHaveBeenCalledTimes(1));
	});

	it("retries a preserved Tracker draft after failure", async () => {
		createWorkItem
			.mockRejectedValueOnce(new Error("network"))
			.mockResolvedValueOnce({ id: 99, key: "CAM-3" });
		const { onClose } = renderModal();
		const title = getTitleInput();
		fireEvent.change(title, { target: { value: "Retry payload" } });
		fireEvent.click(await screen.findByText("Priority"));
		fireEvent.click(await screen.findByRole("option", { name: /High/ }));
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
		expect(
			await screen.findByText("Could not create the item. Try again."),
		).toBeTruthy();
		expect(title.value).toBe("Retry payload");

		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
		await waitFor(() => expect(createWorkItem).toHaveBeenCalledTimes(2));
		await waitFor(() => expect(onClose).toHaveBeenCalled());
		expect(createWorkItem).toHaveBeenLastCalledWith(7, {
			title: "Retry payload",
			priorityId: 10,
		});
		expect(onClose).toHaveBeenCalled();
	});
});

describe("TrackerCreateModal locked project assignment", () => {
	function renderLockedModal(phaseId: number | null = 9) {
		const onClose = vi.fn();
		const onCreated = vi.fn();
		render(
			<TrackerCreateModal
				workspaceId={7}
				statuses={statuses}
				priorities={priorities}
				defaultProjectId={1}
				defaultPhaseId={phaseId}
				onClose={onClose}
				onCreated={onCreated}
			/>,
		);
		return { onClose, onCreated };
	}

	it("hides project and phase pickers when defaultProjectId is set", async () => {
		renderLockedModal();
		await screen.findByText("Priority");
		expect(screen.queryByText("Project")).toBeNull();
		expect(screen.queryByText("Phase")).toBeNull();
	});

	it("submits the locked projectId and phaseId", async () => {
		renderLockedModal(9);
		fireEvent.change(getTitleInput(), {
			target: { value: "In-phase task" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
		await waitFor(() =>
			expect(createWorkItem).toHaveBeenCalledWith(7, {
				title: "In-phase task",
				priorityId: null,
				projectId: 1,
				phaseId: 9,
			}),
		);
	});

	it("submits projectId without phaseId when locked to no phase", async () => {
		renderLockedModal(null);
		fireEvent.change(getTitleInput(), {
			target: { value: "No-phase task" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
		await waitFor(() =>
			expect(createWorkItem).toHaveBeenCalledWith(7, {
				title: "No-phase task",
				priorityId: null,
				projectId: 1,
			}),
		);
		const [, body] = createWorkItem.mock.calls[0] as [
			number,
			Record<string, unknown>,
		];
		expect(body).not.toHaveProperty("phaseId");
	});

	it("keeps locked project and phase on create more reset", async () => {
		renderLockedModal(9);
		fireEvent.click(screen.getByRole("switch", { name: /Create more/ }));
		fireEvent.change(getTitleInput(), {
			target: { value: "First" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
		await waitFor(() => expect(createWorkItem).toHaveBeenCalledTimes(1));

		fireEvent.change(getTitleInput(), {
			target: { value: "Second" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
		await waitFor(() => expect(createWorkItem).toHaveBeenCalledTimes(2));
		expect(createWorkItem).toHaveBeenLastCalledWith(7, {
			title: "Second",
			priorityId: null,
			projectId: 1,
			phaseId: 9,
		});
	});
});

describe("TrackerCreateModal Epic (#475)", () => {
	function renderInProject(defaultEpicId?: number) {
		const onClose = vi.fn();
		render(
			<TrackerCreateModal
				workspaceId={7}
				statuses={statuses}
				priorities={priorities}
				defaultProjectId={1}
				defaultPhaseId={null}
				defaultEpicId={defaultEpicId}
				onClose={onClose}
				onCreated={vi.fn()}
			/>,
		);
		return onClose;
	}
	const chip = (name: string) => screen.findByRole("button", { name });
	const pick = async (trigger: string, option: RegExp) => {
		fireEvent.click(await chip(trigger));
		fireEvent.click(await screen.findByRole("option", { name: option }));
	};
	const submit = (title = "Task") => {
		fireEvent.change(getTitleInput(), { target: { value: title } });
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
	};
	const sent = () => createWorkItem.mock.lastCall?.[1];

	it("creates the task in the picked Epic, also in a locked project", async () => {
		renderInProject();
		await pick("Epic", /CA-40 Checkout/);
		await chip("Epic: Checkout");
		submit();
		await waitFor(() => expect(createWorkItem).toHaveBeenCalled());
		expect(sent()).toMatchObject({ projectId: 1, epicId: 40 });
	});

	it("starts in the given Epic and keeps it with Create more", async () => {
		renderInProject(40);
		await chip("Epic: Checkout");
		fireEvent.click(screen.getByRole("switch", { name: "Create more" }));
		submit("One");
		await waitFor(() => expect(getTitleInput().value).toBe(""));
		submit("Two");
		await waitFor(() => expect(createWorkItem).toHaveBeenCalledTimes(2));
		expect(sent()).toMatchObject({ title: "Two", epicId: 40 });
	});

	it("drops the Epic when another project is picked", async () => {
		renderModal();
		await pick("Project", /Rilis v2/);
		await pick("Epic", /CA-40 Checkout/);
		await pick("Rilis v2", /Rilis v3/);
		submit();
		await waitFor(() => expect(createWorkItem).toHaveBeenCalled());
		expect(sent()).toMatchObject({ projectId: 2 });
		expect(sent()).not.toHaveProperty("epicId");
	});

	it("closes the open Epic list before the dialog on Escape", async () => {
		const onClose = renderInProject();
		fireEvent.click(await chip("Epic"));
		await screen.findByRole("option", { name: /No Epic/ });
		fireEvent.keyDown(document, { key: "Escape" });
		expect(screen.queryByRole("option", { name: /No Epic/ })).toBeNull();
		expect(onClose).not.toHaveBeenCalled();
	});

	it("shows why the server refused the Epic", async () => {
		const reason = "This task's Epic is Done. Reopen the Epic first.";
		createWorkItem.mockRejectedValue(
			new ApiError("Some task fields are invalid", 400, undefined, undefined, {
				epicId: reason,
			}),
		);
		renderInProject(40);
		await chip("Epic: Checkout");
		submit();
		expect((await screen.findByRole("alert")).textContent).toBe(reason);
	});
});

describe("TrackerCreateModal sprint (#409)", () => {
	function renderInSprint() {
		const onClose = vi.fn();
		render(
			<TrackerCreateModal
				workspaceId={7}
				statuses={statuses}
				priorities={priorities}
				defaultProjectId={1}
				defaultPhaseId={null}
				defaultSprint={{ id: 61, name: "Sprint 1" }}
				onClose={onClose}
				onCreated={vi.fn()}
			/>,
		);
		return onClose;
	}
	const submit = (title: string) => {
		fireEvent.change(getTitleInput(), { target: { value: title } });
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
	};
	const sent = () => createWorkItem.mock.lastCall?.[1];

	it("creates in the sprint it names, also with Create more", async () => {
		renderInSprint();
		expect(screen.getByText("Starts in Sprint 1.")).toBeTruthy();
		fireEvent.click(screen.getByRole("switch", { name: "Create more" }));
		submit("One");
		await waitFor(() => expect(getTitleInput().value).toBe(""));
		submit("Two");
		await waitFor(() => expect(createWorkItem).toHaveBeenCalledTimes(2));
		expect(sent()).toMatchObject({ title: "Two", projectId: 1, sprintId: 61 });
	});

	it("says so when the task lost its project and so its sprint", async () => {
		createWorkItem.mockRejectedValueOnce(
			new ApiError("Some task fields are invalid", 400, undefined, undefined, {
				projectId: "project must belong to this workspace",
			}),
		);
		renderInSprint();
		submit("One");
		await screen.findByText(
			"Without its project, this task won't be in Sprint 1.",
		);
		submit("One");
		await waitFor(() => expect(createWorkItem).toHaveBeenCalledTimes(2));
		expect(sent()).not.toHaveProperty("sprintId");
	});

	it.each([
		[
			new ApiError("Some task fields are invalid", 400, undefined, undefined, {
				sprintId: "Choose a sprint from this task's project.",
			}),
			"Choose a sprint from this task's project.",
		],
		[
			new ApiError("This sprint has ended.", 409, "sprint_ended"),
			"This sprint has ended.",
		],
	])("stays open and shows why the sprint was refused", async (err, reason) => {
		createWorkItem.mockRejectedValue(err);
		const onClose = renderInSprint();
		submit("One");
		expect((await screen.findByRole("alert")).textContent).toBe(reason);
		expect(onClose).not.toHaveBeenCalled();
	});
});

describe("TrackerCreateModal assignment preview (#414)", () => {
	it("previews the new item over its sprint", async () => {
		render(
			<TrackerCreateModal
				workspaceId={7}
				statuses={statuses}
				priorities={priorities}
				defaultProjectId={1}
				defaultSprint={{ id: 61, name: "Sprint 1" }}
				onClose={vi.fn()}
				onCreated={vi.fn()}
			/>,
		);
		await waitFor(() =>
			expect(preview).toHaveBeenCalledWith(7, { sprintId: 61 }),
		);
	});
});
