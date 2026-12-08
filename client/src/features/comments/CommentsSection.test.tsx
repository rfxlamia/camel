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
vi.mock("../../api", () => ({
	api: {
		getWorkspaceMembers: (...a: unknown[]) => getWorkspaceMembers(...a),
		listCardComments: (...a: unknown[]) => listCardComments(...a),
		createCardComment: (...a: unknown[]) => createCardComment(...a),
	},
}));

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
});

describe("CommentsSection", () => {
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
});
