import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
	FormField,
	fieldClass,
	fieldShellClass,
	Input,
	Select,
	Textarea,
	textareaClass,
} from "./index";

afterEach(cleanup);

const tokens = (el: Element) => el.className.split(/\s+/);
/** Raw palette colours on colour utilities; semantic tokens and error-500 are fine. */
const RAW_COLOUR =
	/(^|:)(bg|text|border|ring|outline|placeholder|shadow|fill|stroke)-(neutral|primary|white|black|cat-[a-z]+|[a-z]+-\d{2,3})(\/|$)/;

function rawColours(className: string) {
	return className
		.split(/\s+/)
		.filter((t) => RAW_COLOUR.test(t) && !t.endsWith("error-500"));
}

describe("fieldClass", () => {
	it("uses semantic tokens and the field radius", () => {
		const cls = fieldClass("default");
		for (const t of [
			"rounded-field",
			"border",
			"border-field",
			"bg-surface",
			"text-content",
			"placeholder:text-muted",
		])
			expect(cls.split(" ")).toContain(t);
		expect(rawColours(cls)).toEqual([]);
	});

	it("defines each size centrally", () => {
		expect(fieldClass("default")).toMatch(/(^| )px-3 py-2 text-sm( |$)/);
		expect(fieldClass("default").split(" ")).toContain("h-10");
		expect(fieldClass("compact").split(" ")).toContain("h-9");
		expect(fieldClass("toolbar").split(" ")).toContain(
			"any-pointer-coarse:h-11",
		);
		for (const t of ["h-9", "px-2.5", "text-sm"])
			expect(fieldClass("compact").split(" ")).toContain(t);
		const toolbar = fieldClass("toolbar").split(" ");
		for (const t of [
			"h-9",
			"any-pointer-coarse:h-11",
			"px-3.5",
			"text-sm",
			"rounded-toolbar",
		])
			expect(toolbar).toContain(t);
		expect(toolbar).not.toContain("rounded-field");
		expect(rawColours(fieldClass("toolbar"))).toEqual([]);
	});

	it("drives the invalid state from aria-invalid, not a second class", () => {
		const cls = fieldClass("default").split(" ");
		expect(cls).toContain("aria-invalid:border-error-500");
		expect(cls).toContain("aria-invalid:focus:shadow-invalid");
		expect(cls).toContain("not-aria-invalid:focus:border-focus");
		expect(cls).toContain("not-aria-invalid:focus:shadow-focus");
		expect(cls).toContain(
			"enabled:not-aria-invalid:not-aria-disabled:hover:border-field-hover",
		);
		expect(cls).not.toContain("hover:border-field-hover");
	});

	it("has disabled styling and a visible focus treatment", () => {
		const cls = fieldClass("compact").split(" ");
		for (const t of [
			"disabled:cursor-not-allowed",
			"disabled:bg-subtle",
			"disabled:text-disabled",
			"focus:outline-none",
		])
			expect(cls).toContain(t);
	});
});

describe("Input", () => {
	it("renders a native input with the variant classes and native props", () => {
		render(<Input aria-label="Name" variant="compact" defaultValue="Ada" />);
		const input = screen.getByRole("textbox", { name: "Name" });
		expect(input.tagName).toBe("INPUT");
		expect(tokens(input)).toContain("h-9");
		expect(tokens(input)).toContain("rounded-field");
		expect((input as HTMLInputElement).value).toBe("Ada");
	});

	it("puts a leading icon inside the field and pads for it", () => {
		render(
			<Input
				aria-label="Search"
				type="search"
				variant="toolbar"
				leadingIcon={<svg data-testid="icon" />}
			/>,
		);
		const input = screen.getByRole("searchbox", { name: "Search" });
		expect(tokens(input)).toContain("pl-9");
		const slot = screen.getByTestId("icon").parentElement;
		expect(slot?.getAttribute("aria-hidden")).toBe("true");
		expect(slot?.className).toContain("pointer-events-none");
	});

	it("forwards a ref", () => {
		let node: HTMLInputElement | null = null;
		render(
			<Input
				aria-label="Ref"
				ref={(el) => {
					node = el;
				}}
			/>,
		);
		expect(node).toBe(screen.getByRole("textbox", { name: "Ref" }));
	});
});

describe("Textarea", () => {
	it("renders a native textarea with the field classes", () => {
		render(<Textarea aria-label="Notes" />);
		const area = screen.getByRole("textbox", { name: "Notes" });
		expect(area.tagName).toBe("TEXTAREA");
		expect(tokens(area)).toContain("rounded-field");
		expect(tokens(area)).toContain("px-3");
	});
});

describe("Select", () => {
	function renderSelect(props: Partial<Parameters<typeof Select>[0]> = {}) {
		render(
			<Select aria-label="Role" defaultValue="member" {...props}>
				<option value="member">Member</option>
				<option value="admin">Admin</option>
			</Select>,
		);
		return screen.getByRole("combobox", { name: "Role" });
	}

	it("keeps a native select with one shared chevron", () => {
		const select = renderSelect();
		expect(select.tagName).toBe("SELECT");
		expect(tokens(select)).toContain("appearance-none");
		expect(tokens(select)).toContain("w-full");
		expect(tokens(select)).toContain("pr-9");
		const wrapper = select.parentElement as HTMLElement;
		const chevrons = wrapper.querySelectorAll('[data-slot="select-chevron"]');
		expect(chevrons).toHaveLength(1);
		expect(chevrons[0].getAttribute("aria-hidden")).toBe("true");
		expect(chevrons[0].getAttribute("class")).toContain("pointer-events-none");
	});

	it("puts layout classes on the wrapper and uses a tighter chevron gap when compact", () => {
		const select = renderSelect({
			variant: "compact",
			className: "w-full sm:w-auto",
		});
		expect(tokens(select)).toContain("pr-8");
		const wrapper = select.parentElement as HTMLElement;
		expect(wrapper.className.split(" ")).toEqual(
			expect.arrayContaining([
				"relative",
				"inline-block",
				"w-full",
				"sm:w-auto",
			]),
		);
		expect(tokens(select)).not.toContain("sm:w-auto");
	});

	it("passes disabled and the value through", () => {
		const select = renderSelect({ disabled: true });
		expect((select as HTMLSelectElement).disabled).toBe(true);
		expect((select as HTMLSelectElement).value).toBe("member");
	});
});

describe("FormField", () => {
	it("labels the control and wires hint text", () => {
		render(
			<FormField id="ws-name" label="Workspace name" hint="Shown to members">
				{(field) => <Input {...field} />}
			</FormField>,
		);
		const input = screen.getByRole("textbox", { name: "Workspace name" });
		expect(input.id).toBe("ws-name");
		expect(input.getAttribute("aria-invalid")).toBeNull();
		const hint = screen.getByText("Shown to members");
		expect(input.getAttribute("aria-describedby")).toBe(hint.id);
	});

	it("marks the control invalid and describes it by the error", () => {
		render(
			<FormField
				id="user"
				label="Username"
				error="Username is required"
				describedBy="extra"
			>
				{(field) => <Input {...field} />}
			</FormField>,
		);
		const input = screen.getByRole("textbox", { name: "Username" });
		expect(input.getAttribute("aria-invalid")).toBe("true");
		const error = screen.getByText("Username is required");
		expect(error.className).toContain("text-error-500");
		expect(error.className).toContain("text-sm");
		expect(input.getAttribute("aria-describedby")?.split(" ")).toEqual(
			expect.arrayContaining([error.id, "extra"]),
		);
	});

	it("can hide its label visually but keeps the accessible name", () => {
		render(
			<FormField id="role" label="Role" labelHidden>
				{(field) => (
					<Select {...field}>
						<option>Member</option>
					</Select>
				)}
			</FormField>,
		);
		expect(screen.getByText("Role").className).toContain("sr-only");
		expect(screen.getByRole("combobox", { name: "Role" })).toBeTruthy();
	});
});

describe("theme tokens", () => {
	const css = (name: string) =>
		readFileSync(
			fileURLToPath(new URL(`../../${name}`, import.meta.url)),
			"utf8",
		);

	it("maps radius utilities to theme roles", () => {
		const index = css("index.css");
		const inline = index.slice(index.indexOf("@theme inline"));
		expect(inline).toContain("--radius-field: var(--ui-radius-field)");
		expect(inline).toContain("--radius-chip: var(--ui-radius-chip)");
		expect(inline).toContain("--radius-toolbar: var(--ui-radius-toolbar)");
		expect(index).toContain("--ui-radius-field: var(--radius-md)");
		expect(index).toContain("--ui-radius-chip: var(--radius-pill)");
		expect(index).toContain("--ui-radius-toolbar: var(--radius-pill)");
	});

	it("gives Apple compact chip and toolbar corners", () => {
		const apple = css("apple.css");
		expect(apple).toContain("--ui-radius-chip: var(--radius-md)");
		expect(apple).toContain("--ui-radius-toolbar: var(--radius-md)");
	});
});

describe("Textarea height (#362)", () => {
	it("keeps no fixed height so rows can grow", () => {
		render(
			<>
				<Textarea aria-label="Notes" />
				<Textarea aria-label="Short" variant="compact" />
			</>,
		);
		for (const name of ["Notes", "Short"]) {
			const cls = screen.getByRole("textbox", { name }).className.split(" ");
			expect(cls).not.toContain("h-9");
			expect(cls).not.toContain("h-10");
			expect(cls).toContain("resize-y");
		}
	});
});

describe("aria-disabled fields (#362 wave 3)", () => {
	it("styles a readOnly, aria-disabled field as disabled without a live hover", () => {
		const cls = fieldClass("compact").split(" ");
		for (const token of [
			"aria-disabled:bg-subtle",
			"aria-disabled:text-disabled",
			"aria-disabled:cursor-not-allowed",
		]) {
			expect(cls, token).toContain(token);
		}
		expect(cls).toContain(
			"enabled:not-aria-invalid:not-aria-disabled:hover:border-field-hover",
		);
		expect(cls).not.toContain(
			"enabled:not-aria-invalid:hover:border-field-hover",
		);
	});
});

describe("fieldShellClass (#362 wave 3)", () => {
	it("draws the field look on a wrapper around a token or combobox input", () => {
		const cls = fieldShellClass().split(" ");
		for (const token of [
			"border",
			"border-field",
			"bg-surface",
			"rounded-field",
			"min-h-10",
			"px-2",
			"py-1.5",
			"hover:border-field-hover",
			"focus-within:border-focus",
			"focus-within:shadow-focus",
			"transition-[border-color,box-shadow]",
			"motion-reduce:transition-none",
		]) {
			expect(cls, token).toContain(token);
		}
		expect(cls).not.toContain("h-10");
	});
});

describe("touch text size (#362, 16px on coarse pointers)", () => {
	it("keeps 14px text and switches to the base size on coarse pointers", () => {
		for (const variant of ["default", "compact", "toolbar"] as const) {
			const cls = fieldClass(variant).split(" ");
			expect(cls, variant).toContain("text-sm");
			expect(cls, variant).toContain("any-pointer-coarse:text-base");
		}
	});

	it("applies it to textareas and selects", () => {
		render(
			<>
				<Textarea aria-label="Notes" />
				<Textarea aria-label="Short" variant="compact" />
				<Select aria-label="Pick">
					<option>One</option>
				</Select>
			</>,
		);
		for (const el of [
			screen.getByRole("textbox", { name: "Notes" }),
			screen.getByRole("textbox", { name: "Short" }),
			screen.getByRole("combobox", { name: "Pick" }),
		]) {
			expect(el.className.split(" ")).toContain("any-pointer-coarse:text-base");
		}
	});

	it("sizes the borderless input inside a field shell", () => {
		expect(fieldShellClass().split(" ")).toContain(
			"any-pointer-coarse:[&_input]:text-base",
		);
	});
});

describe("Input trailing slot (#362 wave 5b)", () => {
	it("puts a trailing control inside the field and pads for it", () => {
		render(
			<Input
				aria-label="Secret"
				className="mt-1.5"
				trailing={<button type="button">Show</button>}
			/>,
		);
		const input = screen.getByRole("textbox", { name: "Secret" });
		const wrapper = input.parentElement as HTMLElement;
		expect(tokens(wrapper)).toEqual(
			expect.arrayContaining(["relative", "block", "mt-1.5"]),
		);
		expect(tokens(input)).toEqual(expect.arrayContaining(["w-full", "pr-11"]));
		expect(tokens(input)).not.toContain("mt-1.5");
		expect(tokens(input)).not.toContain("pl-9");
		expect(wrapper.contains(screen.getByRole("button", { name: "Show" }))).toBe(
			true,
		);
		expect(input.hasAttribute("trailing")).toBe(false);
	});

	it("pads both sides with a leading icon and a trailing control", () => {
		render(
			<Input
				aria-label="Both"
				leadingIcon={<svg />}
				trailing={<button type="button">Go</button>}
			/>,
		);
		const input = screen.getByRole("textbox", { name: "Both" });
		expect(tokens(input)).toEqual(expect.arrayContaining(["pl-9", "pr-11"]));
	});
});

describe("textareaClass (#362 wave 5b)", () => {
	it("is the Textarea look without the resize rule, for library textareas", () => {
		const cls = textareaClass().split(" ");
		for (const t of [
			"rounded-field",
			"border-field",
			"px-3",
			"py-2",
			"text-sm",
			"any-pointer-coarse:text-base",
		])
			expect(cls, t).toContain(t);
		expect(cls).not.toContain("resize-y");
		expect(cls.some((t) => /^h-\d/.test(t))).toBe(false);
		expect(textareaClass("compact").split(" ")).toContain("py-1.5");
	});

	it("is what Textarea renders, plus resize-y", () => {
		render(<Textarea aria-label="Notes" />);
		const el = screen.getByRole("textbox", { name: "Notes" });
		expect(tokens(el)).toEqual(
			expect.arrayContaining([...textareaClass().split(" "), "resize-y"]),
		);
	});
});
