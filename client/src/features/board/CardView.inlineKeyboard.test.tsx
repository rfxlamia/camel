import { DndContext } from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Card } from "../../types";
import type { SaveCardResult } from "./boardContextDefinition";
import CardView from "./CardView";

// AC8 sweep (#271): every inline control on a board card is a real button
// that opens with the keyboard, closes on Escape with focus back on it, and
// never lets a press or key reach the card's drag listeners.

const apiMocks = vi.hoisted(() => ({
	listChecklistItems: vi.fn(),
	listCardComments: vi.fn(),
	getWorkspaceMembers: vi.fn(),
}));

vi.mock("../../api", () => ({ api: apiMocks }));

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: 7 }),
}));

vi.mock("../../shared/TaskMetadataCatalogProvider", () => ({
	useTaskMetadataCatalogs: () => ({
		assignee: {
			status: "ready",
			items: [
				{ userId: 1, username: "ana", displayName: "Ana", role: "member" },
			],
		},
		priority: {
			status: "ready",
			items: [
				{ id: 10, kind: "priority", name: "Low", position: 1, colour: "#888" },
			],
		},
		label: {
			status: "ready",
			items: [
				{ id: 5, kind: "label", name: "Bug", position: 1, colour: "#888" },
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

const subject: Card = {
	id: 41,
	key: "CA-41",
	columnId: 1,
	title: "Plan the launch",
	description: "",
	position: 1,
	version: 3,
	createdAt: "2026-08-01T00:00:00.000Z",
	updatedAt: "2026-08-01T00:00:00.000Z",
	startedAt: null,
	doneAt: null,
	dueDate: null,
	assignees: [],
	projectId: 12,
	projectName: "Apollo",
	phaseId: null,
	phaseName: null,
	checklist: { done: 1, total: 2 },
	recentComments: [
		{
			id: 7,
			body: "Sent to the client",
			truncated: false,
			imageCount: 0,
			author: { id: 2, username: "rina", displayName: "Rina" },
			createdAt: "2026-12-01T00:00:00.000Z",
		},
	],
};

const CHIPS = [
	"Due date: not set",
	"Assignees: none",
	"Priority: none",
	"Labels: none",
	"Project: Apollo",
	"Phase: none",
	/^Checklist/,
	"Comment by Rina",
	"Reply to Rina",
] as const;

function renderCard(save: () => Promise<SaveCardResult> = async () => "saved") {
	const onDragStart = vi.fn();
	const onSaveCard = vi.fn(save);
	const parentKeyDown = vi.fn();
	const parentPointerDown = vi.fn();
	render(
		<div onKeyDown={parentKeyDown} onPointerDown={parentPointerDown}>
			<DndContext onDragStart={onDragStart}>
				<SortableContext items={[`card-${subject.id}`]}>
					<CardView card={subject} onOpen={vi.fn()} onSaveCard={onSaveCard} />
				</SortableContext>
			</DndContext>
		</div>,
	);
	return { onDragStart, onSaveCard, parentKeyDown, parentPointerDown };
}

async function nextFrame() {
	await act(async () => {
		await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
	});
}

const wrapper = () =>
	screen
		.getByText(subject.title)
		.closest("[aria-roledescription]") as HTMLElement;

describe("CardView inline controls: keyboard and drag (AC8)", () => {
	beforeEach(() => {
		apiMocks.listChecklistItems.mockReset();
		apiMocks.listChecklistItems.mockResolvedValue({ items: [] });
		apiMocks.listCardComments.mockResolvedValue({ comments: [] });
		apiMocks.getWorkspaceMembers.mockResolvedValue({ members: [] });
	});
	afterEach(() => cleanup());

	it("starts a keyboard drag from the card itself (harness check)", () => {
		const { onDragStart } = renderCard();
		wrapper().focus();
		fireEvent.keyDown(wrapper(), { key: " ", code: "Space" });
		expect(onDragStart).toHaveBeenCalledTimes(1);
	});

	for (const name of CHIPS) {
		describe(String(name), () => {
			const chip = () => screen.getByRole("button", { name });

			it("is a focusable native button", () => {
				renderCard();
				const el = chip();
				expect(el.tagName).toBe("BUTTON");
				expect(el.getAttribute("type")).toBe("button");
				expect(el.tabIndex).toBe(0);
				el.focus();
				expect(document.activeElement).toBe(el);
			});

			it("never starts a drag from a key or press", () => {
				const { onDragStart, parentKeyDown, parentPointerDown } = renderCard();
				const el = chip();
				el.focus();
				for (const [key, code] of [
					[" ", "Space"],
					["Enter", "Enter"],
				]) {
					const event = new KeyboardEvent("keydown", {
						key,
						code,
						bubbles: true,
						cancelable: true,
					});
					el.dispatchEvent(event);
					// Not cancelled, so the browser still activates the button.
					expect(event.defaultPrevented).toBe(false);
				}
				fireEvent.pointerDown(el, { button: 0, isPrimary: true });
				expect(onDragStart).not.toHaveBeenCalled();
				expect(parentKeyDown).not.toHaveBeenCalled();
				expect(parentPointerDown).not.toHaveBeenCalled();
			});

			it("opens, closes on Escape and returns focus to the chip", async () => {
				renderCard();
				const el = chip();
				el.focus();
				await act(async () => {
					fireEvent.click(el);
				});
				await nextFrame();
				expect(screen.getByRole("dialog")).toBeTruthy();
				expect(el.getAttribute("aria-expanded")).toBe("true");
				fireEvent.keyDown(document.activeElement ?? document.body, {
					key: "Escape",
				});
				await nextFrame();
				expect(screen.queryByRole("dialog")).toBeNull();
				expect(document.activeElement).toBe(chip());
			});
		});
	}

	it("keeps Open details keys away from the drag listeners", () => {
		const { onDragStart, parentKeyDown } = renderCard();
		const button = screen.getByRole("button", {
			name: `Open details for ${subject.title}`,
		});
		button.focus();
		fireEvent.keyDown(button, { key: " ", code: "Space" });
		fireEvent.keyDown(button, { key: "Enter", code: "Enter" });
		expect(onDragStart).not.toHaveBeenCalled();
		expect(parentKeyDown).not.toHaveBeenCalled();
	});

	// AC9: a stale write (409) leaves the card on its saved value; saveCard
	// itself shows the conflict message and refreshes the board.
	const PICKS: [string, () => void][] = [
		["Priority: none", () => fireEvent.click(option(/Low/))],
		["Labels: none", () => fireEvent.click(option(/Bug/))],
		["Assignees: none", () => fireEvent.click(option(/Ana/))],
		["Project: Apollo", () => fireEvent.click(option(/No project/))],
		["Phase: none", () => fireEvent.click(option(/Design/))],
		[
			"Due date: not set",
			() => {
				fireEvent.change(screen.getByLabelText("Due date value"), {
					target: { value: "2026-12-20" },
				});
				fireEvent.click(screen.getByRole("button", { name: "Close due date" }));
			},
		],
	];

	for (const [name, pick] of PICKS) {
		it(`keeps ${name} on its saved value after a conflict`, async () => {
			const { onSaveCard } = renderCard(async () => "conflict");
			fireEvent.click(screen.getByRole("button", { name }));
			await act(async () => pick());
			await nextFrame();
			expect(onSaveCard).toHaveBeenCalledTimes(1);
			fireEvent.keyDown(document.activeElement ?? document.body, {
				key: "Escape",
			});
			await nextFrame();
			// Same accessible name: the face still shows the saved value.
			const chip = screen.getByRole("button", { name });
			expect(chip.getAttribute("aria-disabled")).not.toBe("true");
			expect(onSaveCard).toHaveBeenCalledTimes(1);
		});
	}
});

const option = (name: RegExp) => screen.getByRole("option", { name });
