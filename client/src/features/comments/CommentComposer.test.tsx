// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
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
		expect(onSubmit).toHaveBeenCalledWith("thanks @s");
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
