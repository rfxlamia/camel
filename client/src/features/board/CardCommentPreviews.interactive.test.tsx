import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CardComment } from "../comments";
import type { CardCommentPreview } from "./boardTypes";
import { CardCommentPreviews } from "./CardCommentPreviews";

const apiMocks = vi.hoisted(() => ({
	listCardComments: vi.fn(),
	createCardComment: vi.fn(),
	getWorkspaceMembers: vi.fn(),
	uploadCardAttachments: vi.fn(),
}));

// A plain factory: with importOriginal the comments module, which the real
// api facade imports, would keep the real api.
vi.mock("../../api", () => ({ api: apiMocks }));

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: 7 }),
}));

const rina = { id: 1, username: "rina", displayName: "Rina" };
const budi = { id: 2, username: "budi", displayName: "Budi" };

const preview = (
	id: number,
	author: CardCommentPreview["author"],
	minute: number,
): CardCommentPreview => ({
	id,
	body: `Comment ${id}`,
	truncated: false,
	imageCount: 0,
	author,
	createdAt: `2026-12-12T10:0${minute}:00.000Z`,
});

const full = (
	p: CardCommentPreview,
	overrides: Partial<CardComment> = {},
): CardComment => ({
	id: p.id,
	cardId: 41,
	body: p.body,
	author: p.author,
	attachments: [],
	createdAt: p.createdAt,
	...overrides,
});

const OLDER = preview(1, rina, 1);
const NEWER = preview(2, budi, 2);

function renderList(comments = [OLDER, NEWER]) {
	return render(
		<CardCommentPreviews cardId={41} comments={comments} interactive />,
	);
}

async function nextFrame() {
	await act(async () => {
		await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
	});
}

const bodies = () =>
	Array.from(document.querySelectorAll("[data-comment-id]")).map((li) =>
		li.getAttribute("data-comment-id"),
	);

describe("CardCommentPreviews (interactive)", () => {
	beforeEach(() => {
		for (const mock of Object.values(apiMocks)) mock.mockReset();
		apiMocks.getWorkspaceMembers.mockResolvedValue({
			members: [
				{ userId: 1, username: "rina", displayName: "Rina", role: "member" },
			],
		});
	});
	afterEach(() => cleanup());

	it("opens the full comment with its images and focuses the popover", async () => {
		apiMocks.listCardComments.mockResolvedValue({
			comments: [
				full(OLDER, {
					body: "The whole text",
					attachments: [
						{
							id: 9,
							thumbnailUrl: "/t/9",
							originalUrl: "/o/9",
							downloadUrl: "/d/9",
							mimeType: "image/png",
							createdAt: "",
						},
					],
				}),
			],
		});
		renderList();
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Comment by Rina" }));
		});
		await nextFrame();
		const dialog = screen.getByRole("dialog", { name: "Comment" });
		expect(dialog.textContent).toContain("The whole text");
		// A long comment scrolls inside the popover instead of leaving the screen.
		expect(dialog.querySelector(".overflow-y-auto")?.textContent).toContain(
			"The whole text",
		);
		expect(screen.getByAltText("Image 1 from Rina")).toBeTruthy();
		expect(document.activeElement).toBe(dialog);
		expect(apiMocks.listCardComments).toHaveBeenCalledWith(7, 41);
		expect(screen.queryByRole("textbox")).toBeNull();
	});

	it("falls back to the preview when the full comment fails to load", async () => {
		apiMocks.listCardComments.mockRejectedValue(new Error("offline"));
		renderList();
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Comment by Rina" }));
		});
		const dialog = screen.getByRole("dialog", { name: "Comment" });
		expect(dialog.textContent).toContain("Comment 1");
		expect(screen.getByRole("alert").textContent).toBe(
			"Couldn't load the full comment.",
		);
	});

	it("loads members only when Reply opens", async () => {
		renderList();
		expect(apiMocks.getWorkspaceMembers).not.toHaveBeenCalled();
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Reply to Rina" }));
		});
		expect(apiMocks.getWorkspaceMembers).toHaveBeenCalledTimes(1);
	});

	it("replies to the older comment and shows the reply as the newest", async () => {
		const reply = full(preview(3, budi, 3), { body: "@rina done" });
		apiMocks.createCardComment.mockResolvedValue(reply);
		renderList();
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Reply to Rina" }));
		});
		const box = screen.getByRole("textbox") as HTMLTextAreaElement;
		expect(box.value).toBe("@rina ");
		expect(document.activeElement).toBe(box);
		fireEvent.change(box, { target: { value: "@rina done" } });
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Comment" }));
		});
		expect(apiMocks.createCardComment).toHaveBeenCalledWith(
			7,
			41,
			"@rina done",
		);
		expect(screen.queryByRole("dialog")).toBeNull();
		// The replied-to comment left the two shown; focus went to the reply.
		expect(bodies()).toEqual(["2", "3"]);
		expect(document.activeElement).toBe(
			document.querySelector(
				'[data-comment-id="3"] [data-comment-trigger="reply"]',
			),
		);
	});

	it("keeps the popover and the draft when posting fails", async () => {
		apiMocks.createCardComment.mockRejectedValue(new Error("offline"));
		renderList();
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Reply to Budi" }));
		});
		fireEvent.change(screen.getByRole("textbox"), {
			target: { value: "@budi ok" },
		});
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Comment" }));
		});
		expect(screen.getByRole("dialog", { name: "Reply" })).toBeTruthy();
		expect(screen.getByRole("alert").textContent).toContain(
			"Couldn't post your comment",
		);
		expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe(
			"@budi ok",
		);
	});

	it("keeps the reply popover and draft when a Cmd+Enter post fails", async () => {
		apiMocks.createCardComment.mockRejectedValue(new Error("offline"));
		renderList();
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Reply to Budi" }));
		});
		const box = screen.getByRole("textbox");
		fireEvent.change(box, { target: { value: "@budi ok" } });
		await act(async () => {
			fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });
		});
		expect(apiMocks.createCardComment).toHaveBeenCalledTimes(1);
		expect(screen.getByRole("dialog", { name: "Reply" })).toBeTruthy();
		expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe(
			"@budi ok",
		);
		expect(screen.getByRole("alert").textContent).toContain(
			"Couldn't post your comment",
		);
	});

	it("lets Escape close the mention list first, then the popover", async () => {
		renderList();
		const reply = screen.getByRole("button", { name: "Reply to Budi" });
		await act(async () => {
			fireEvent.click(reply);
		});
		const box = screen.getByRole("textbox");
		fireEvent.change(box, { target: { value: "@ri" } });
		expect(screen.getByRole("listbox")).toBeTruthy();
		fireEvent.keyDown(box, { key: "Escape" });
		expect(screen.queryByRole("listbox")).toBeNull();
		expect(screen.getByRole("dialog", { name: "Reply" })).toBeTruthy();
		expect((box as HTMLTextAreaElement).value).toBe("@ri");
		fireEvent.keyDown(box, { key: "Escape" });
		await nextFrame();
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: "Reply to Budi" }),
		);
	});

	it("moves focus to the list when a refresh drops the open comment", async () => {
		apiMocks.listCardComments.mockResolvedValue({ comments: [] });
		const { rerender } = renderList();
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Comment by Rina" }));
		});
		rerender(
			<CardCommentPreviews
				cardId={41}
				comments={[NEWER, preview(4, rina, 4)]}
				interactive
			/>,
		);
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(document.activeElement).toBe(
			screen.getByRole("list", { name: "Latest comments" }),
		);
	});
});
