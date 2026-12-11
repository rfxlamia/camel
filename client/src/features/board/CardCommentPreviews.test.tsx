import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { CardCommentPreview } from "./boardTypes";
import { CardCommentPreviews } from "./CardCommentPreviews";

const preview = (
	id: number,
	overrides: Partial<CardCommentPreview> = {},
): CardCommentPreview => ({
	id,
	body: `Comment ${id}`,
	truncated: false,
	imageCount: 0,
	author: { id: 1, username: "rina", displayName: "Rina" },
	createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
	...overrides,
});

const items = () =>
	within(screen.getByRole("list", { name: "Latest comments" })).getAllByRole(
		"listitem",
	);

describe("CardCommentPreviews", () => {
	afterEach(() => cleanup());

	it("shows the comments in the order given, oldest first", () => {
		render(
			<CardCommentPreviews cardId={41} comments={[preview(1), preview(2)]} />,
		);
		expect(items().map((li) => li.textContent)).toEqual([
			expect.stringContaining("Comment 1"),
			expect.stringContaining("Comment 2"),
		]);
		expect(items()[0].textContent).toContain("Rina");
		expect(items()[0].querySelector("time")?.textContent).toBe("2h ago");
	});

	it("renders nothing for a card without comments", () => {
		const { container, rerender } = render(
			<CardCommentPreviews cardId={41} comments={[]} />,
		);
		expect(container.innerHTML).toBe("");
		rerender(<CardCommentPreviews cardId={41} comments={undefined} />);
		expect(container.innerHTML).toBe("");
	});

	it("names a deleted author 'Someone' with initials", () => {
		render(
			<CardCommentPreviews
				cardId={41}
				comments={[preview(1, { author: null })]}
			/>,
		);
		expect(items()[0].textContent).toContain("Someone");
		expect(items()[0].querySelector("img")).toBeNull();
	});

	it("marks a cut body and clamps it to two lines", () => {
		render(
			<CardCommentPreviews
				cardId={41}
				comments={[preview(1, { body: "Long start", truncated: true })]}
			/>,
		);
		const body = screen.getByText("Long start…");
		expect(body.className).toContain("line-clamp-2");
		expect(body.className).toContain("whitespace-pre-line");
	});

	it("hints at images on the comment", () => {
		render(
			<CardCommentPreviews
				cardId={41}
				comments={[preview(1, { imageCount: 2 })]}
			/>,
		);
		expect(screen.getByLabelText("2 images")).toBeTruthy();
	});

	it("shows 'Image' for a comment that is only images", () => {
		// Synthetic fixture: the API needs text today, so this cannot be posted.
		render(
			<CardCommentPreviews
				cardId={41}
				comments={[preview(1, { body: "", imageCount: 1 })]}
			/>,
		);
		expect(screen.getByText("Image")).toBeTruthy();
		expect(screen.getByLabelText("1 image")).toBeTruthy();
	});

	it("keeps mentions as plain text", () => {
		render(
			<CardCommentPreviews
				cardId={41}
				comments={[preview(1, { body: "@budi cek ya" })]}
			/>,
		);
		expect(screen.getByText("@budi cek ya").tagName).toBe("SPAN");
	});
});
