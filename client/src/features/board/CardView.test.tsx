import { DndContext } from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatCompletionInstant } from "../../shared/formatting";
import type { Card, CardAttachment } from "../../types";
import CardView, { CardBody } from "./CardView";

const apiMocks = vi.hoisted(() => ({
	createTrackerProject: vi.fn(),
	createTrackerPhase: vi.fn(),
	createTrackerVocabulary: vi.fn(),
}));

vi.mock("../../api", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../../api")>();
	return { ...actual, api: { ...actual.api, ...apiMocks } };
});

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: 7 }),
}));

vi.mock("../../shared/TaskMetadataCatalogProvider", () => ({
	useTaskMetadataCatalogs: () => ({
		assignee: {
			status: "ready",
			items: [
				{ userId: 1, username: "ana", displayName: "Ana", role: "member" },
				{ userId: 2, username: "budi", displayName: "Budi", role: "member" },
			],
		},
		priority: {
			status: "ready",
			items: [
				{ id: 10, kind: "priority", name: "Low", position: 1, colour: "#888" },
				{
					id: 12,
					kind: "priority",
					name: "High",
					position: 3,
					colour: "#e5484d",
				},
			],
		},
		label: {
			status: "ready",
			items: [
				{ id: 5, kind: "label", name: "Bug", position: 1, colour: "#888" },
				{ id: 6, kind: "label", name: "Feature", position: 2, colour: "#888" },
			],
		},
		project: {
			status: "ready",
			items: [
				{
					id: 12,
					name: "Apollo",
					startDate: null,
					endDate: null,
					position: 1,
					version: 1,
					phases: [
						{
							id: 17,
							projectId: 12,
							name: "Design",
							subtitle: "",
							startDate: null,
							endDate: null,
							position: 1,
							version: 1,
							createdAt: "",
							updatedAt: "",
						},
					],
				},
			],
		},
		retry: () => {},
	}),
}));

function makeAttachment(
	id: number,
	label: "A" | "B" | "C",
	createdAt = `2026-09-05T10:0${id}:00.000Z`,
): CardAttachment {
	return {
		id,
		thumbnailUrl: `/api/workspaces/7/cards/41/attachments/${id}/thumbnail-${label}`,
		originalUrl: `/api/workspaces/7/cards/41/attachments/${id}/original-${label}`,
		downloadUrl: `/api/workspaces/7/cards/41/attachments/${id}/original/download-${label}`,
		mimeType: "image/png",
		createdAt,
	};
}

const card = (overrides: Partial<Card> = {}): Card => ({
	id: 41,
	key: "CA-41",
	columnId: 1,
	title: "Keep the title visible",
	description: "",
	position: 1,
	version: 1,
	createdAt: "2026-08-01T00:00:00.000Z",
	updatedAt: "2026-08-01T00:00:00.000Z",
	startedAt: null,
	doneAt: null,
	dueDate: null,
	assignees: [],
	...overrides,
});

describe("CardBody", () => {
	afterEach(() => {
		cleanup();
		vi.useRealTimers();
	});

	it("Scan a task with metadata", () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(2026, 8, 6, 12));
		const cover = makeAttachment(1, "A");
		render(
			<CardBody
				card={card({
					key: "WEB-12",
					title: "Prepare design review",
					dueDate: "2026-09-05",
					labels: [
						{
							id: 7,
							kind: "label",
							name: "Design",
							position: 1,
							colour: "oklch(68% 0.15 290)",
						},
					],
					assignees: [
						{ id: 1, username: "ada", displayName: "Ada Lovelace" },
						{ id: 2, username: "grace", displayName: "Grace Hopper" },
						{ id: 3, username: "alan", displayName: "Alan Turing" },
						{ id: 4, username: "katherine", displayName: "Katherine Johnson" },
					],
					attachments: [makeAttachment(2, "B"), cover],
				})}
			/>,
		);

		const label = screen.getByText("Design");
		expect(label.classList.contains("bg-cat-lavender-200")).toBe(true);
		expect(label.classList.contains("text-cat-lavender-700")).toBe(true);
		expect(screen.getByText("WEB-12")).toBeTruthy();
		expect(screen.getByText("Prepare design review")).toBeTruthy();
		expect(screen.getByTitle("Overdue").textContent).toBe("Sep 5");
		const avatars = screen.getAllByLabelText(/^Assigned to /);
		expect(avatars.map((avatar) => avatar.textContent)).toEqual([
			"AL",
			"GH",
			"AT",
		]);
		expect(avatars.every((avatar) => avatar.style.width === "24px")).toBe(true);
		expect(screen.getByTitle("Katherine Johnson").textContent).toBe("+1");
		expect(
			screen
				.getByRole("img", {
					name: "Attachment preview for Prepare design review",
				})
				.getAttribute("src"),
		).toBe(cover.thumbnailUrl);
		expect(screen.getByLabelText("1 more attachments").textContent).toBe("+1");
	});

	it("Read cards with missing metadata", () => {
		const legacy = render(
			<CardBody card={card({ key: undefined, title: "Legacy card" })} />,
		);
		// Due-date and assignee chips always render so empty fields stay visible (#271).
		expect(legacy.container.textContent).toBe(
			"No labelsLegacy cardNo priorityNo projectNo due dateUnassigned",
		);
		expect(legacy.container.querySelector("img")).toBeNull();

		render(
			<CardBody
				card={card({
					labels: [
						{
							id: 9,
							kind: "label",
							name: "Imported",
							position: 1,
							colour: "unknown-label-paint",
						},
					],
				})}
			/>,
		);
		const label = screen.getByText("Imported");
		expect(label.classList.contains("bg-neutral-100")).toBe(true);
		expect(label.classList.contains("text-neutral-600")).toBe(true);
	});

	it("Read a completed card", () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(2026, 8, 6, 12));
		render(
			<CardBody
				card={card({
					dueDate: "2026-09-05",
					doneAt: "2026-09-06T01:00:00.000Z",
				})}
			/>,
		);

		expect(screen.getByLabelText("Done")).toBeTruthy();
		const doneAt = "2026-09-06T01:00:00.000Z";
		expect(screen.queryByText(/,\s\d{2}:\d{2}/)).toBeNull();
		expect(
			screen.queryByText(formatCompletionInstant(doneAt) ?? ""),
		).toBeNull();
		expect(screen.queryByText(doneAt)).toBeNull();
		const date = screen.getByTitle("Due date");
		expect(date.textContent).toBe("Sep 5");
		expect(screen.queryByTitle("Overdue")).toBeNull();
		expect(screen.queryByRole("progressbar")).toBeNull();
		expect(date.classList.contains("text-sm")).toBe(true);
	});

	it("renders no checklist progress bar on open or done cards (#235)", () => {
		const open = render(<CardBody card={card()} />);
		const openView = within(open.container);
		expect(openView.queryByRole("progressbar")).toBeNull();
		expect(openView.queryByText(/^\s*\d+\s*\/\s*\d+\s*$/)).toBeNull();
		expect(openView.queryByLabelText("Done")).toBeNull();
		cleanup();

		const done = render(
			<CardBody card={card({ doneAt: "2026-09-06T01:00:00.000Z" })} />,
		);
		const doneView = within(done.container);
		expect(doneView.queryByRole("progressbar")).toBeNull();
		expect(doneView.queryByText(/^\s*\d+\s*\/\s*\d+\s*$/)).toBeNull();
		expect(doneView.getByLabelText("Done")).toBeTruthy();
	});

	it("shows the comment count on the card face only when there are comments (#237)", () => {
		const { rerender } = render(<CardBody card={card({ commentCount: 2 })} />);
		expect(screen.getByLabelText("2 comments").textContent).toBe("2");
		rerender(<CardBody card={card({ commentCount: 1 })} />);
		expect(screen.getByLabelText("1 comment").textContent).toBe("1");
		rerender(<CardBody card={card({ commentCount: 0 })} />);
		expect(screen.queryByLabelText(/comments?$/)).toBeNull();
		rerender(<CardBody card={card()} />);
		expect(screen.queryByLabelText(/comments?$/)).toBeNull();
	});

	it("shows checklist done/total on the card face without a progress bar (#237)", () => {
		const { rerender } = render(
			<CardBody card={card({ checklist: { done: 1, total: 3 } })} />,
		);
		expect(screen.getByLabelText("Checklist: 1 of 3 done").textContent).toBe(
			"1/3",
		);
		expect(screen.queryByRole("progressbar")).toBeNull();
		rerender(<CardBody card={card({ checklist: { done: 0, total: 0 } })} />);
		expect(screen.queryByLabelText(/^Checklist:/)).toBeNull();
		rerender(<CardBody card={card()} />);
		expect(screen.queryByLabelText(/^Checklist:/)).toBeNull();
	});

	it("shows the server key on the card face while keeping the title", () => {
		render(<CardBody card={card()} />);

		expect(screen.getByText("CA-41")).toBeTruthy();
		expect(screen.getByText("Keep the title visible")).toBeTruthy();
	});

	it("shows a multiline task description as plain card text", () => {
		const description = "Confirm the scope.\nReview the draft.";
		render(<CardBody card={card({ description })} />);

		const preview = screen.getByText("Confirm the scope. Review the draft.");
		expect(preview.tagName).toBe("P");
		expect(preview.textContent).toBe(description);
		expect(preview.classList.contains("font-mono")).toBe(false);
		expect(preview.classList.contains("bg-neutral-100")).toBe(false);
	});

	it("shows the project on its own and removes cleared badges", () => {
		const { rerender } = render(
			<CardBody card={card({ projectName: "Project A1", phaseName: null })} />,
		);

		expect(screen.getByText("Project A1")).toBeTruthy();
		expect(screen.queryByText("Phase:", { exact: false })).toBeNull();

		rerender(<CardBody card={card({ projectName: null, phaseName: null })} />);
		expect(screen.queryByText("Project A1")).toBeNull();
	});

	it("keeps longer server keys readable without falling back to the numeric id", () => {
		const key = "CAMEL-TRACKER-123456789";
		render(<CardBody card={card({ key })} />);

		expect(screen.getByText(key)).toBeTruthy();
		expect(screen.queryByText("41", { exact: true })).toBeNull();
	});

	it("renders no numeric fallback for old cards without a key", () => {
		render(<CardBody card={card({ key: undefined })} />);

		expect(screen.getByText("Keep the title visible")).toBeTruthy();
		expect(screen.queryByText("41", { exact: true })).toBeNull();
	});

	it("shows the server-ordered cover thumbnail and +N badge for multiple attachments", () => {
		const attachments = [
			makeAttachment(1, "A"),
			makeAttachment(2, "B"),
			makeAttachment(3, "C"),
		];
		render(<CardBody card={card({ attachments })} />);

		const cover = screen.getByRole("img", {
			name: "Attachment preview for Keep the title visible",
		});
		expect(cover.getAttribute("src")).toBe(attachments[0].thumbnailUrl);
		expect(screen.getByText("+2")).toBeTruthy();
		expect(screen.getByLabelText("2 more attachments")).toBeTruthy();
		expect(screen.getByText("Keep the title visible")).toBeTruthy();
	});

	it("derives the cover from the earliest server-ordered attachment", () => {
		const attachments = [
			makeAttachment(1, "A", "2026-09-05T10:11:00.000Z"),
			makeAttachment(2, "B", "2026-09-05T10:10:00.000Z"),
		];
		render(<CardBody card={card({ attachments })} />);

		const cover = screen.getByRole("img", {
			name: "Attachment preview for Keep the title visible",
		});
		expect(cover.getAttribute("src")).toBe(attachments[1]!.thumbnailUrl);
	});

	it("shows a single cover without a badge when only one attachment exists", () => {
		const attachments = [makeAttachment(1, "A")];
		render(<CardBody card={card({ attachments })} />);

		expect(
			screen
				.getByRole("img", {
					name: "Attachment preview for Keep the title visible",
				})
				.getAttribute("src"),
		).toBe(attachments[0].thumbnailUrl);
		expect(screen.queryByText(/^\+/)).toBeNull();
		expect(screen.queryByLabelText(/more attachments/)).toBeNull();
	});

	it("falls back to the original when the cover thumbnail fails without looping", () => {
		const attachments = [makeAttachment(1, "A")];
		render(<CardBody card={card({ attachments })} />);

		const cover = screen.getByRole("img", {
			name: "Attachment preview for Keep the title visible",
		});
		fireEvent.error(cover);

		expect(cover.getAttribute("src")).toBe(attachments[0].originalUrl);
		fireEvent.error(cover);
		expect(cover.getAttribute("src")).toBe(attachments[0].originalUrl);
	});

	it("renders plain card content without cover or badge when attachments are empty", () => {
		render(<CardBody card={card({ attachments: [] })} />);

		expect(screen.queryByRole("img")).toBeNull();
		expect(screen.queryByText(/^\+/)).toBeNull();
		expect(screen.getByText("Keep the title visible")).toBeTruthy();
	});

	it("reverts to plain card content after the last attachment is removed", () => {
		const { rerender } = render(
			<CardBody
				card={card({
					attachments: [makeAttachment(1, "A"), makeAttachment(2, "B")],
				})}
			/>,
		);

		expect(screen.getByRole("img")).toBeTruthy();
		expect(screen.getByText("+1")).toBeTruthy();

		rerender(<CardBody card={card({ attachments: [] })} />);

		expect(screen.queryByRole("img")).toBeNull();
		expect(screen.queryByText(/^\+/)).toBeNull();
		expect(screen.getByText("Keep the title visible")).toBeTruthy();
	});
});

describe("CardView inline due date", () => {
	afterEach(() => cleanup());

	function renderCard(overrides: Partial<Card> = {}) {
		const onOpen = vi.fn();
		const onSaveCard = vi.fn().mockResolvedValue("saved");
		const subject = card({ version: 3, ...overrides });
		render(
			<DndContext>
				<SortableContext items={[`card-${subject.id}`]}>
					<CardView card={subject} onOpen={onOpen} onSaveCard={onSaveCard} />
				</SortableContext>
			</DndContext>,
		);
		return { onOpen, onSaveCard };
	}

	it("shows the empty due-date chip on a card without a date", () => {
		renderCard();
		expect(
			screen.getByRole("button", { name: "Due date: not set" }).textContent,
		).toContain("No due date");
	});

	it("saves a picked date with the card version without opening the panel", async () => {
		const { onOpen, onSaveCard } = renderCard();
		fireEvent.click(screen.getByRole("button", { name: "Due date: not set" }));
		fireEvent.change(screen.getByLabelText("Due date value"), {
			target: { value: "2026-12-20" },
		});
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Close due date" }));
		});
		expect(onSaveCard).toHaveBeenCalledWith(41, {
			dueDate: "2026-12-20",
			version: 3,
		});
		expect(onOpen).not.toHaveBeenCalled();
	});

	it("clears the date through saveCard", async () => {
		const { onOpen, onSaveCard } = renderCard({ dueDate: "2026-12-20" });
		fireEvent.click(screen.getByRole("button", { name: /^Due date: Dec 20/ }));
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Clear due date" }));
		});
		expect(onSaveCard).toHaveBeenCalledWith(41, { dueDate: null, version: 3 });
		expect(onOpen).not.toHaveBeenCalled();
	});

	it("saves picked assignees with the card version without opening the panel", async () => {
		const { onOpen, onSaveCard } = renderCard({
			assignees: [{ id: 1, username: "ana", displayName: "Ana" }],
		});
		fireEvent.click(screen.getByRole("button", { name: "Assignees: Ana" }));
		fireEvent.click(screen.getByRole("option", { name: /Budi/ }));
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Close assignees" }));
		});
		expect(onSaveCard).toHaveBeenCalledWith(41, {
			assigneeIds: [1, 2],
			version: 3,
		});
		expect(onOpen).not.toHaveBeenCalled();
	});

	it("saves a picked priority with the card version without opening the panel", async () => {
		const { onOpen, onSaveCard } = renderCard();
		fireEvent.click(screen.getByRole("button", { name: "Priority: none" }));
		await act(async () => {
			fireEvent.click(screen.getByRole("option", { name: /High/ }));
		});
		expect(onSaveCard).toHaveBeenCalledWith(41, { priorityId: 12, version: 3 });
		expect(onOpen).not.toHaveBeenCalled();
	});

	it("saves toggled labels with the card version without opening the panel", async () => {
		const { onOpen, onSaveCard } = renderCard();
		fireEvent.click(screen.getByRole("button", { name: "Labels: none" }));
		await act(async () => {
			fireEvent.click(screen.getByRole("option", { name: /Feature/ }));
		});
		expect(onSaveCard).toHaveBeenCalledWith(41, { labelIds: [6], version: 3 });
		expect(onOpen).not.toHaveBeenCalled();
	});

	it("saves a picked project and clears the phase", async () => {
		const { onOpen, onSaveCard } = renderCard();
		expect(screen.queryByRole("button", { name: /^Phase/ })).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Project: none" }));
		await act(async () => {
			fireEvent.click(screen.getByRole("option", { name: /Apollo/ }));
		});
		expect(onSaveCard).toHaveBeenCalledWith(41, {
			projectId: 12,
			phaseId: null,
			version: 3,
		});
		expect(onOpen).not.toHaveBeenCalled();
	});

	it("saves a picked phase within the card's project", async () => {
		const { onSaveCard } = renderCard({
			projectId: 12,
			projectName: "Apollo",
			phaseId: null,
			phaseName: null,
		});
		fireEvent.click(screen.getByRole("button", { name: "Phase: none" }));
		await act(async () => {
			fireEvent.click(screen.getByRole("option", { name: /Design/ }));
		});
		expect(onSaveCard).toHaveBeenCalledWith(41, { phaseId: 17, version: 3 });
	});

	it("keeps an icon-only checklist control on editable cards without items", () => {
		renderCard({ checklist: { done: 0, total: 0 } });
		const icon = screen.getByRole("button", {
			name: "Checklist: no items, add one",
		});
		const priority = screen.getByRole("button", { name: "Priority: none" });
		// Same flex row as the other chips, ordered after them.
		const row = icon.parentElement?.parentElement;
		expect(row?.contains(priority)).toBe(true);
		expect(icon.parentElement?.className).toContain("order-last");
	});

	it("reveals the details row but does not open the details when the body is clicked or Enter is pressed (#279)", () => {
		const { onOpen } = renderCard();
		fireEvent.click(screen.getByText("Keep the title visible"));
		expect(screen.getByTestId("card-details-reveal").dataset.revealed).toBe(
			"true",
		);
		const wrapper = screen
			.getByText("Keep the title visible")
			.closest("[aria-roledescription]") as HTMLElement;
		wrapper.focus();
		fireEvent.keyDown(wrapper, { key: "Enter" });
		expect(onOpen).not.toHaveBeenCalled();
	});

	it("opens the details from the explicit button only", () => {
		const parent = { onPointerDown: vi.fn() };
		const onOpen = vi.fn();
		const subject = card({ version: 3 });
		render(
			<div onPointerDown={parent.onPointerDown}>
				<DndContext>
					<SortableContext items={[`card-${subject.id}`]}>
						<CardView card={subject} onOpen={onOpen} onSaveCard={vi.fn()} />
					</SortableContext>
				</DndContext>
			</div>,
		);
		const button = screen.getByRole("button", {
			name: "Open details for Keep the title visible",
		});
		fireEvent.pointerDown(button);
		expect(parent.onPointerDown).not.toHaveBeenCalled();
		fireEvent.click(button);
		expect(onOpen).toHaveBeenCalledTimes(1);
		expect(onOpen).toHaveBeenCalledWith(subject);
	});

	it("shows the newest comments above the details row (#271)", () => {
		renderCard({
			recentComments: [
				{
					id: 9,
					body: "Sent to the client",
					truncated: false,
					imageCount: 0,
					author: { id: 2, username: "budi", displayName: "Budi" },
					createdAt: "2026-12-01T00:00:00.000Z",
				},
			],
		});
		const list = screen.getByRole("list", { name: "Latest comments" });
		const details = screen.getByRole("button", {
			name: "Open details for Keep the title visible",
		});
		expect(list.textContent).toContain("Sent to the client");
		expect(
			list.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it("shows the comments on the static drag-overlay body too (#271)", () => {
		render(
			<CardBody
				card={card({
					recentComments: [
						{
							id: 9,
							body: "Sent to the client",
							truncated: false,
							imageCount: 0,
							author: null,
							createdAt: "2026-12-01T00:00:00.000Z",
						},
					],
				})}
			/>,
		);
		expect(screen.getByRole("list", { name: "Latest comments" })).toBeTruthy();
	});

	it("shows no details button on a read-only card body", () => {
		render(<CardBody card={card()} />);
		expect(screen.queryByRole("button", { name: /Open details/ })).toBeNull();
	});
});

describe("Compact Level", () => {
	afterEach(() => {
		cleanup();
		level.value = "Low";
	});
	const filled: Partial<Card> = {
		labels: [
			{ id: 5, name: "Bug", kind: "label", position: 1, colour: "#888" },
		],
		priority: {
			id: 12,
			name: "High",
			kind: "priority",
			position: 3,
			colour: "#888",
		},
		projectId: 12,
		projectName: "Apollo",
		phaseId: 17,
		phaseName: "Design",
		checklist: { done: 0, total: 1 },
		dueDate: "2026-12-20",
		assignees: [{ id: 1, username: "ana", displayName: "Ana" }],
	};
	const body = (values: Partial<Card>) => (
		<CardView card={card(values)} onOpen={vi.fn()} onSaveCard={vi.fn()} />
	);
	it.each([
		"Low",
		"Medium",
		"High",
	])("updates every chip as fields fill and clear at %s", (choice) => {
		level.value = choice;
		const view = render(body({}));
		const button = (name: string | RegExp) =>
			screen.queryByRole("button", { name });
		const empty = () => {
			for (const name of [
				"Priority: none",
				"Assignees: none",
				"Due date: not set",
			])
				expect(Boolean(button(name)), name).toBe(choice !== "High");
			for (const name of [
				"Labels: none",
				"Project: none",
				"Checklist: no items, add one",
			])
				expect(Boolean(button(name)), name).toBe(choice === "Low");
		};
		empty();
		view.rerender(body(filled));
		for (const name of [
			"Labels: Bug",
			"Priority: High",
			"Project: Apollo",
			"Phase: Design",
			"Checklist: 0 of 1 done",
			"Assignees: Ana",
			/^Due date: Dec 20/,
		])
			expect(button(name), String(name)).toBeTruthy();
		view.rerender(body({ projectId: 12, projectName: "Apollo" }));
		expect(Boolean(button("Phase: none"))).toBe(choice === "Low");
		view.rerender(body({}));
		empty();
	});
	it.each([
		"Labels: Bug",
		"Assignees: Ana",
	])("dismisses the open picker when %s clears", (name) => {
		level.value = "High";
		const view = render(body(filled));
		fireEvent.click(screen.getByRole("button", { name }));
		expect(screen.getAllByRole("option").length).toBeGreaterThan(0);
		view.rerender(body({}));
		expect(screen.queryByRole("option")).toBeNull();
		view.rerender(body(filled));
		expect(screen.queryByRole("option")).toBeNull();
	});
});

const level = vi.hoisted(() => ({ value: "Low" }));
vi.mock("../settings", () => ({
	useCompactLevel: () => ({ level: level.value }),
}));

describe("Compact rows", () => {
	afterEach(() => {
		cleanup();
		level.value = "Low";
	});
	it("collapses all three empty rows without mutating the card", () => {
		const subject = card({ key: undefined });
		const before = structuredClone(subject);
		const save = vi.fn();
		const tree = () => (
			<CardView card={subject} onOpen={vi.fn()} onSaveCard={save} />
		);
		const view = render(tree());
		const title = screen.getByText(subject.title).parentElement!;
		const rows = [
			title.previousElementSibling,
			title.nextElementSibling,
			title.nextElementSibling?.nextElementSibling,
		] as HTMLElement[];
		expect(rows.map((row) => row.hidden)).toEqual([false, false, false]);
		level.value = "High";
		view.rerender(tree());
		expect(rows.map((row) => row.hidden)).toEqual([true, true, true]);
		for (const row of rows) expect(row.classList.contains("flex")).toBe(false);
		level.value = "Medium";
		view.rerender(tree());
		expect(rows.map((row) => row.hidden)).toEqual([true, false, false]);
		expect(subject).toEqual(before);
		expect(save).not.toHaveBeenCalled();
	});
	it("keeps a lone key, project and comment count without empty chip gaps", () => {
		level.value = "High";
		render(
			<CardBody card={card({ projectName: "Apollo", commentCount: 1 })} />,
		);
		const key = screen.getByText("CA-41");
		const count = screen.getByLabelText("1 comment");
		for (const node of [key, count, screen.getByText("Apollo")])
			expect(node.closest("[hidden]")).toBeNull();
		expect(key.previousElementSibling?.hasAttribute("hidden")).toBe(true);
		expect(count.nextElementSibling?.hasAttribute("hidden")).toBe(true);
	});
});
