import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const prepareImageAttachment = vi.fn();
vi.mock("../../shared/imageAttachments", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../shared/imageAttachments")>()),
	prepareImageAttachment: (...a: unknown[]) => prepareImageAttachment(...a),
}));

import { CommentComposer } from "./CommentComposer";

const members = [
	{ userId: 1, username: "sinta", displayName: "Sinta Dewi" },
	{ userId: 2, username: "budi", displayName: "Budi Santoso" },
];

afterEach(cleanup);

function setup(withMembers = true) {
	const onSubmit = vi.fn().mockResolvedValue(undefined);
	render(
		<CommentComposer
			onSubmit={onSubmit}
			members={withMembers ? members : undefined}
		/>,
	);
	const box = screen.getByLabelText("Write a comment") as HTMLTextAreaElement;
	const type = (value: string) => fireEvent.change(box, { target: { value } });
	return { onSubmit, box, type };
}

describe("CommentComposer mention picker", () => {
	it("lists matching members after @ and inserts the chosen one", () => {
		const { box, type, onSubmit } = setup();
		type("hi @si");
		const list = screen.getByRole("listbox", { name: "Mention someone" });
		const options = screen.getAllByRole("option");
		expect(options.map((o) => o.textContent)).toEqual([
			expect.stringContaining("@sinta"),
		]);
		expect(list.textContent).not.toContain("budi");

		fireEvent.keyDown(box, { key: "Enter" });
		expect(box.value).toBe("hi @sinta ");
		expect(screen.queryByRole("listbox")).toBe(null);
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("moves with the arrow keys and picks with a click", () => {
		const { box, type } = setup();
		type("@");
		fireEvent.keyDown(box, { key: "ArrowDown" });
		const options = screen.getAllByRole("option");
		expect(options[1].getAttribute("aria-selected")).toBe("true");
		expect(box.getAttribute("aria-activedescendant")).toBe(options[1].id);
		fireEvent.mouseDown(options[1]);
		expect(box.value).toBe("@budi ");
	});

	it("closes on Escape without letting the key reach the page", () => {
		const { box, type } = setup();
		const onWindowKey = vi.fn();
		window.addEventListener("keydown", onWindowKey);
		type("@s");
		fireEvent.keyDown(box, { key: "Escape" });
		window.removeEventListener("keydown", onWindowKey);
		expect(screen.queryByRole("listbox")).toBe(null);
		expect(onWindowKey).not.toHaveBeenCalled();
	});

	it("still sends on Cmd/Ctrl+Enter while the list is open", () => {
		const { box, type, onSubmit } = setup();
		type("thanks @s");
		fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });
		expect(onSubmit).toHaveBeenCalledWith("thanks @s", []);
	});

	it("shows nothing without members or matches", () => {
		const { type } = setup(false);
		type("@s");
		expect(screen.queryByRole("listbox")).toBe(null);
		cleanup();
		const second = setup();
		second.type("@zz");
		expect(screen.queryByRole("listbox")).toBe(null);
	});
});

describe("CommentComposer images", () => {
	const png = (name: string) => new File(["x"], name, { type: "image/png" });

	it("adds chosen images as removable chips and sends them", async () => {
		prepareImageAttachment.mockImplementation(async (file: File) => ({
			kind: "valid",
			file,
			original: file,
			thumbnail: file,
			prepared: { thumbnail: file, original: file },
		}));
		const { type, onSubmit } = setup();
		fireEvent.change(screen.getByLabelText("Attach image"), {
			target: { files: [png("a.png"), png("b.png")] },
		});
		await screen.findByRole("button", { name: "Remove b.png" });
		fireEvent.click(screen.getByRole("button", { name: "Remove a.png" }));
		expect(screen.queryByRole("button", { name: "Remove a.png" })).toBe(null);

		type("see this");
		fireEvent.click(screen.getByRole("button", { name: "Comment" }));
		await waitFor(() =>
			expect(onSubmit).toHaveBeenCalledWith("see this", [
				{ thumbnail: expect.any(File), original: expect.any(File) },
			]),
		);
		expect(onSubmit.mock.calls[0][1][0].original.name).toBe("b.png");
	});

	it("keeps the image chips while the comment is sending", async () => {
		prepareImageAttachment.mockImplementation(async (file: File) => ({
			kind: "valid",
			file,
			original: file,
			thumbnail: file,
			prepared: { thumbnail: file, original: file },
		}));
		let finish: () => void = () => {};
		const onSubmit = vi.fn(
			() =>
				new Promise<void>((resolve) => {
					finish = resolve;
				}),
		);
		render(<CommentComposer onSubmit={onSubmit} />);
		fireEvent.change(screen.getByLabelText("Attach image"), {
			target: { files: [png("a.png")] },
		});
		const remove = (await screen.findByRole("button", {
			name: "Remove a.png",
		})) as HTMLButtonElement;
		fireEvent.change(screen.getByLabelText("Write a comment"), {
			target: { value: "with a picture" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Comment" }));
		await waitFor(() => expect(remove.disabled).toBe(true));
		finish();
		await waitFor(() =>
			expect(screen.queryByRole("button", { name: "Remove a.png" })).toBe(null),
		);
	});

	it("shows why a file can't be attached", async () => {
		prepareImageAttachment.mockImplementation(async (file: File) => ({
			kind: "invalid",
			file,
			original: file,
			error: "Only PNG and JPEG accepted",
		}));
		setup();
		fireEvent.change(screen.getByLabelText("Attach image"), {
			target: { files: [png("doc.gif")] },
		});
		expect((await screen.findByRole("alert")).textContent).toContain(
			"Only PNG and JPEG accepted",
		);
		expect(screen.queryByRole("button", { name: "Remove doc.gif" })).toBe(null);
	});
});

it("says when a draft starts and ends, also when it goes away", async () => {
	const onDraftChange = vi.fn();
	const onSubmit = vi.fn().mockResolvedValue(undefined);
	const view = render(
		<CommentComposer onSubmit={onSubmit} onDraftChange={onDraftChange} />,
	);
	const write = (value: string) =>
		fireEvent.change(screen.getByRole("textbox"), { target: { value } });
	write(" ");
	expect(onDraftChange).not.toHaveBeenCalled();
	write("Hi");
	write("Hi all");
	expect(onDraftChange.mock.calls).toEqual([[true]]);
	fireEvent.click(screen.getByRole("button", { name: "Comment" }));
	await waitFor(() => expect(onDraftChange).toHaveBeenLastCalledWith(false));
	write("More");
	view.unmount();
	expect(onDraftChange.mock.calls).toEqual([[true], [false], [true], [false]]);
});
