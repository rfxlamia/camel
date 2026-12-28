import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetCardVersions } from "../../shared/cardVersionRegistry";

const { api, board, prepareImageAttachment } = vi.hoisted(() => ({
	api: {
		getCard: vi.fn(),
		listChecklistItems: vi.fn(),
		updateChecklistItem: vi.fn(),
		listCardComments: vi.fn(),
		getWorkspaceMembers: vi.fn(),
		uploadCardAttachments: vi.fn(),
		deleteCardAttachment: vi.fn(),
	},
	board: { refreshTick: 0 },
	prepareImageAttachment: vi.fn(),
}));
vi.mock("../../api", () => ({ api }));
vi.mock("./BoardContext", () => ({ useBoard: () => ({ ...board }) }));
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: 7 }),
}));
vi.mock("../../shared/imageAttachments", async (original) => ({
	...(await original<object>()),
	prepareImageAttachment,
}));

import { SubtaskCardSections } from "./SubtaskCardSections";

const image = {
	id: 31,
	position: 1,
	thumbnailUrl: "/thumb",
	originalUrl: "/original",
};
const card = (over = {}) => ({ id: 8, version: 4, attachments: [], ...over });
const sections = <SubtaskCardSections workspaceId={7} cardId={8} />;

beforeEach(() => {
	board.refreshTick = 0;
	api.getCard.mockResolvedValue(card());
	api.listChecklistItems.mockResolvedValue({
		items: [{ id: 5, title: "Mobile", done: false }],
		cardVersion: 4,
	});
	api.listCardComments.mockResolvedValue({ comments: [] });
	api.getWorkspaceMembers.mockResolvedValue({ members: [] });
	vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
	cleanup();
	resetCardVersions();
	vi.resetAllMocks();
});

describe("SubtaskCardSections", () => {
	it("shows the Subtask's own checklist, images and comments", async () => {
		api.updateChecklistItem.mockResolvedValue({
			id: 5,
			title: "Mobile",
			done: true,
			cardVersion: 5,
		});
		render(sections);
		fireEvent.click(await screen.findByRole("checkbox", { name: "Mobile" }));
		await screen.findByLabelText("1 of 1 done");
		expect(api.updateChecklistItem.mock.calls[0].slice(0, 3)).toEqual([
			7, 8, 5,
		]);
		expect(screen.getByRole("region", { name: "Images" })).toBeTruthy();
		expect(screen.getByRole("region", { name: "Comments" })).toBeTruthy();
		expect(api.listCardComments).toHaveBeenCalledWith(7, 8);
	});

	it("uploads and deletes images, and a failed reload is no failed upload", async () => {
		prepareImageAttachment.mockResolvedValue({ kind: "valid", prepared: {} });
		api.uploadCardAttachments.mockResolvedValue({ attachments: [image] });
		render(sections);
		fireEvent.click(await screen.findByRole("button", { name: "Add images" }));
		// The page's editing lease leaves this portaled dialog alone.
		expect(
			screen.getByRole("dialog").closest("[data-no-card-lease]"),
		).not.toBeNull();
		api.getCard.mockResolvedValueOnce(card({ attachments: [image] }));
		const pick = () =>
			fireEvent.change(screen.getByLabelText("Select images"), {
				target: { files: [new File(["x"], "a.png", { type: "image/png" })] },
			});
		pick();
		await screen.findByRole("button", { name: "View attachment 31" });
		expect(api.uploadCardAttachments).toHaveBeenCalledWith(7, 8, [{}]);

		api.getCard.mockRejectedValueOnce(new Error("offline"));
		fireEvent.click(screen.getByRole("button", { name: "Add images" }));
		pick();
		await waitFor(() => expect(api.getCard).toHaveBeenCalledTimes(3));
		await screen.findByRole("button", { name: "Add images" });
		expect(screen.queryByRole("alert")).toBeNull();
		expect(
			screen.getByRole("button", { name: "View attachment 31" }),
		).toBeTruthy();

		fireEvent.click(
			screen.getByRole("button", { name: "Delete attachment 31" }),
		);
		fireEvent.click(screen.getByRole("button", { name: /^Delete( image)?$/ }));
		await screen.findByText("No images attached yet.");
		expect(api.deleteCardAttachment).toHaveBeenCalledWith(7, 8, 31);
	});

	it("tells its owner about a started comment (#600)", async () => {
		const onCommentDraft = vi.fn();
		render(
			<SubtaskCardSections
				workspaceId={7}
				cardId={8}
				onCommentDraft={onCommentDraft}
			/>,
		);
		const region = await screen.findByRole("region", { name: "Comments" });
		const comment = await within(region).findByRole("textbox");
		fireEvent.change(comment, { target: { value: "Almost" } });
		expect(onCommentDraft).toHaveBeenLastCalledWith(true);
		fireEvent.change(comment, { target: { value: "" } });
		expect(onCommentDraft).toHaveBeenLastCalledWith(false);
	});

	it("offers a retry when the first load fails", async () => {
		api.getCard.mockRejectedValueOnce(new Error("offline"));
		render(sections);
		expect((await screen.findByRole("alert")).textContent).toBe(
			"Couldn't load the checklist, images and comments.",
		);
		fireEvent.click(screen.getByRole("button", { name: "Try again" }));
		await screen.findByRole("checkbox", { name: "Mobile" });
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("reloads with the Board and drops an older answer", async () => {
		let answerFirst = (_card: unknown) => {};
		api.getCard.mockReturnValueOnce(
			new Promise((resolve) => {
				answerFirst = resolve;
			}),
		);
		const { rerender } = render(sections);
		api.getCard.mockResolvedValueOnce(card({ attachments: [image] }));
		board.refreshTick = 1;
		rerender(<SubtaskCardSections workspaceId={7} cardId={8} />);
		await screen.findByRole("button", { name: "View attachment 31" });
		await act(async () => answerFirst(card()));
		expect(
			screen.getByRole("button", { name: "View attachment 31" }),
		).toBeTruthy();
	});
});
