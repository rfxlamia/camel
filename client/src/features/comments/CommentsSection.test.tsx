import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CardComment } from "./commentTypes";

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: 7 }),
}));

const listCardComments = vi.fn();
const createCardComment = vi.fn();
const getWorkspaceMembers = vi.fn();
const uploadCardAttachments = vi.fn();
vi.mock("../../api", () => ({
	api: {
		uploadCardAttachments: (...a: unknown[]) => uploadCardAttachments(...a),
		getWorkspaceMembers: (...a: unknown[]) => getWorkspaceMembers(...a),
		listCardComments: (...a: unknown[]) => listCardComments(...a),
		createCardComment: (...a: unknown[]) => createCardComment(...a),
	},
}));

const prepareImageAttachment = vi.fn();
vi.mock("../../shared/imageAttachments", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../shared/imageAttachments")>()),
	prepareImageAttachment: (...a: unknown[]) => prepareImageAttachment(...a),
}));

import { ApiError } from "../../shared/apiRequest";
import { CommentsSection } from "./CommentsSection";

function comment(patch: Partial<CardComment>): CardComment {
	return {
		id: 1,
		cardId: 5,
		body: "hello",
		author: { id: 11, username: "sinta", displayName: "Sinta" },
		attachments: [],
		createdAt: "2026-06-11T00:00:00.000Z",
		...patch,
	};
}

afterEach(cleanup);

beforeEach(() => {
	listCardComments.mockReset();
	createCardComment.mockReset();
	getWorkspaceMembers.mockReset();
	getWorkspaceMembers.mockResolvedValue({ members: [] });
	uploadCardAttachments.mockReset();
	prepareImageAttachment.mockReset();
	prepareImageAttachment.mockImplementation(async (file: File) => ({
		kind: "valid",
		file,
		original: file,
		thumbnail: file,
		prepared: { thumbnail: file, original: file },
	}));
});

describe("CommentsSection", () => {
	it("is read only on a card of an archived project (#564)", async () => {
		listCardComments.mockResolvedValue({
			comments: [comment({ body: "first" })],
			projectArchived: true,
		});
		render(<CommentsSection cardId={5} refreshTick={0} />);
		await screen.findByText("first");
		expect(screen.queryByRole("textbox")).toBeNull();
	});

	it("lists comments oldest first with author and body", async () => {
		listCardComments.mockResolvedValue({
			comments: [
				comment({ id: 1, body: "first" }),
				comment({ id: 2, body: "second", author: null }),
			],
		});
		render(<CommentsSection cardId={5} refreshTick={0} />);
		const items = await screen.findAllByRole("listitem");
		expect(items.map((li) => li.textContent)).toEqual([
			expect.stringContaining("first"),
			expect.stringContaining("second"),
		]);
		expect(items[0].textContent).toContain("Sinta");
		expect(items[1].textContent).toContain("Someone");
		expect(listCardComments).toHaveBeenCalledWith(7, 5);
	});

	it("shows an empty state", async () => {
		listCardComments.mockResolvedValue({ comments: [] });
		render(<CommentsSection cardId={5} refreshTick={0} />);
		expect(await screen.findByText("No comments yet.")).toBeTruthy();
	});

	it("posts a comment and shows it without refetching", async () => {
		listCardComments.mockResolvedValue({ comments: [] });
		createCardComment.mockResolvedValue(comment({ id: 9, body: "new one" }));
		render(<CommentsSection cardId={5} refreshTick={0} />);
		await screen.findByText("No comments yet.");
		const box = screen.getByLabelText("Write a comment");
		const send = screen.getByRole("button", { name: "Comment" });
		expect((send as HTMLButtonElement).disabled).toBe(true);
		fireEvent.change(box, { target: { value: "  new one " } });
		fireEvent.click(send);
		expect(await screen.findByText("new one")).toBeTruthy();
		expect(createCardComment).toHaveBeenCalledWith(7, 5, "new one");
		expect(listCardComments).toHaveBeenCalledTimes(1);
		expect((box as HTMLTextAreaElement).value).toBe("");
	});

	it("keeps the text and shows an error when posting fails", async () => {
		listCardComments.mockResolvedValue({ comments: [] });
		createCardComment.mockRejectedValue(new Error("boom"));
		render(<CommentsSection cardId={5} refreshTick={0} />);
		await screen.findByText("No comments yet.");
		const box = screen.getByLabelText("Write a comment");
		fireEvent.change(box, { target: { value: "keep me" } });
		fireEvent.click(screen.getByRole("button", { name: "Comment" }));
		expect(await screen.findByRole("alert")).toBeTruthy();
		expect((box as HTMLTextAreaElement).value).toBe("keep me");
	});

	it("submits with Ctrl+Enter", async () => {
		listCardComments.mockResolvedValue({ comments: [] });
		createCardComment.mockResolvedValue(comment({ id: 3, body: "quick" }));
		render(<CommentsSection cardId={5} refreshTick={0} />);
		await screen.findByText("No comments yet.");
		const box = screen.getByLabelText("Write a comment");
		fireEvent.change(box, { target: { value: "quick" } });
		fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });
		await waitFor(() =>
			expect(createCardComment).toHaveBeenCalledWith(7, 5, "quick"),
		);
	});

	it("refetches when the board refreshes", async () => {
		listCardComments.mockResolvedValue({ comments: [] });
		const { rerender } = render(<CommentsSection cardId={5} refreshTick={0} />);
		await screen.findByText("No comments yet.");
		listCardComments.mockResolvedValue({
			comments: [comment({ id: 4, body: "from a teammate" })],
		});
		rerender(<CommentsSection cardId={5} refreshTick={1} />);
		expect(await screen.findByText("from a teammate")).toBeTruthy();
		expect(listCardComments).toHaveBeenCalledTimes(2);
	});

	it("says when comments can't load and hides the composer until a refresh works", async () => {
		listCardComments.mockRejectedValueOnce(new Error("boom"));
		const { rerender } = render(<CommentsSection cardId={5} refreshTick={0} />);
		const alert = await screen.findByRole("alert");
		expect(alert.textContent).toBe("Couldn't load comments.");
		expect(screen.queryByLabelText("Write a comment")).toBe(null);

		listCardComments.mockResolvedValueOnce({
			comments: [comment({ id: 3, body: "back" })],
		});
		rerender(<CommentsSection cardId={5} refreshTick={1} />);
		await screen.findByText("back");
		expect(screen.queryByRole("alert")).toBe(null);
		expect(screen.getByLabelText("Write a comment")).toBeTruthy();
	});

	it("keeps the list and the draft when a later refresh fails", async () => {
		listCardComments.mockResolvedValueOnce({
			comments: [comment({ id: 3, body: "earlier" })],
		});
		const { rerender } = render(<CommentsSection cardId={5} refreshTick={0} />);
		await screen.findByText("earlier");
		const box = screen.getByLabelText("Write a comment") as HTMLTextAreaElement;
		fireEvent.change(box, { target: { value: "half written" } });
		listCardComments.mockRejectedValueOnce(new Error("boom"));
		rerender(<CommentsSection cardId={5} refreshTick={1} />);
		expect((await screen.findByRole("alert")).textContent).toBe(
			"Couldn't load comments.",
		);
		expect(screen.getByText("earlier")).toBeTruthy();
		expect(screen.getByLabelText("Write a comment")).toBe(box);
		expect(box.value).toBe("half written");
	});

	it("locks the box while a comment is sending", async () => {
		listCardComments.mockResolvedValue({ comments: [] });
		let finish: (c: CardComment) => void = () => {};
		createCardComment.mockReturnValue(
			new Promise<CardComment>((resolve) => {
				finish = resolve;
			}),
		);
		render(<CommentsSection cardId={5} refreshTick={0} />);
		await screen.findByText("No comments yet.");
		const box = screen.getByLabelText("Write a comment") as HTMLTextAreaElement;
		fireEvent.change(box, { target: { value: "on its way" } });
		fireEvent.click(screen.getByRole("button", { name: "Comment" }));
		await waitFor(() => expect(box.readOnly).toBe(true));
		finish(comment({ id: 8, body: "on its way" }));
		await screen.findByText("on its way");
		expect(box.readOnly).toBe(false);
		expect(box.value).toBe("");
	});

	it("offers the workspace's members in the mention picker", async () => {
		listCardComments.mockResolvedValue({ comments: [] });
		getWorkspaceMembers.mockResolvedValue({
			members: [
				{ userId: 2, username: "budi", displayName: "Budi", role: "member" },
			],
		});
		render(<CommentsSection cardId={5} refreshTick={0} />);
		await screen.findByText("No comments yet.");
		await waitFor(() => expect(getWorkspaceMembers).toHaveBeenCalledWith(7));
		const box = screen.getByLabelText("Write a comment");
		await waitFor(() => {
			fireEvent.change(box, { target: { value: "@b" } });
			expect(screen.getByRole("option").textContent).toContain("@budi");
		});
	});

	it("keeps the composer when members can't load", async () => {
		listCardComments.mockResolvedValue({ comments: [] });
		getWorkspaceMembers.mockRejectedValue(new Error("nope"));
		render(<CommentsSection cardId={5} refreshTick={0} />);
		await screen.findByText("No comments yet.");
		expect(screen.getByLabelText("Write a comment")).toBeTruthy();
	});

	describe("images (#237 B5)", () => {
		const shot = (id: number) => ({
			id,
			thumbnailUrl: `/api/t/${id}`,
			originalUrl: `/api/o/${id}`,
			downloadUrl: `/api/d/${id}`,
			mimeType: "image/png",
			createdAt: "2026-06-11T00:00:00.000Z",
		});
		const upload = (accepted: number[], extra: object = {}) => ({
			attachments: accepted.map(shot),
			acceptedCount: accepted.length,
			addedCount: accepted.length,
			rejectedCount: 0,
			requestedCount: accepted.length,
			total: accepted.length,
			totalCount: accepted.length,
			limit: 3,
			...extra,
		});

		async function writeWithImage(text: string, names = ["photo.png"]) {
			listCardComments.mockResolvedValue({ comments: [] });
			render(<CommentsSection cardId={5} refreshTick={0} />);
			await screen.findByText("No comments yet.");
			fireEvent.change(screen.getByLabelText("Attach image"), {
				target: {
					files: names.map((n) => new File(["x"], n, { type: "image/png" })),
				},
			});
			await screen.findByRole("button", { name: `Remove ${names[0]}` });
			fireEvent.change(screen.getByLabelText("Write a comment"), {
				target: { value: text },
			});
			fireEvent.click(screen.getByRole("button", { name: "Comment" }));
		}

		it("shows a comment's images as thumbnails", async () => {
			listCardComments.mockResolvedValue({
				comments: [comment({ id: 1, attachments: [shot(21)] })],
			});
			render(<CommentsSection cardId={5} refreshTick={0} />);
			const img = (await screen.findByAltText(
				"Image 1 from Sinta",
			)) as HTMLImageElement;
			expect(img.getAttribute("src")).toBe("/api/t/21");
			expect(img.closest("a")?.getAttribute("href")).toBe("/api/o/21");
		});

		it("uploads the images to the card, then posts the comment with their ids", async () => {
			uploadCardAttachments.mockResolvedValue(upload([21]));
			createCardComment.mockResolvedValue(
				comment({ id: 9, body: "look", attachments: [shot(21)] }),
			);
			await writeWithImage("look");
			await screen.findByAltText("Image 1 from Sinta");
			expect(uploadCardAttachments).toHaveBeenCalledWith(7, 5, [
				expect.objectContaining({ thumbnail: expect.any(File) }),
			]);
			expect(createCardComment).toHaveBeenCalledWith(7, 5, "look", [21]);
			expect(screen.queryByRole("button", { name: "Remove photo.png" })).toBe(
				null,
			);
		});

		it("keeps text and images and shows why when the card is full", async () => {
			uploadCardAttachments.mockRejectedValue(
				new ApiError("This card already has 3 images", 409),
			);
			await writeWithImage("look");
			expect((await screen.findByRole("alert")).textContent).toBe(
				"This card already has 3 images",
			);
			expect(createCardComment).not.toHaveBeenCalled();
			expect(
				(screen.getByLabelText("Write a comment") as HTMLTextAreaElement).value,
			).toBe("look");
			expect(
				screen.getByRole("button", { name: "Remove photo.png" }),
			).toBeTruthy();
		});

		it("does not upload again when only posting the comment failed", async () => {
			uploadCardAttachments.mockResolvedValue(upload([21]));
			createCardComment
				.mockRejectedValueOnce(new Error("boom"))
				.mockResolvedValueOnce(comment({ id: 9, body: "look" }));
			await writeWithImage("look");
			await screen.findByRole("alert");
			fireEvent.click(screen.getByRole("button", { name: "Comment" }));
			await screen.findByText("look", { selector: "p" });
			expect(uploadCardAttachments).toHaveBeenCalledTimes(1);
			expect(createCardComment).toHaveBeenLastCalledWith(7, 5, "look", [21]);
		});

		it("posts what fit and says when the card limit cut images", async () => {
			uploadCardAttachments.mockResolvedValue(
				upload([21], {
					requestedCount: 2,
					rejectedCount: 1,
					message: "1 of 2 images added",
				}),
			);
			createCardComment.mockResolvedValue(comment({ id: 9, body: "two" }));
			await writeWithImage("two", ["a.png", "b.png"]);
			expect((await screen.findByRole("status")).textContent).toBe(
				"1 of 2 images added",
			);
			expect(createCardComment).toHaveBeenCalledWith(7, 5, "two", [21]);
		});
	});
});
