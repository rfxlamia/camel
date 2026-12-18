import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Chip, chipClass } from "./Chip";

afterEach(cleanup);

// Palette colour utilities (bg-neutral-100, ring-ink, text-primary-600 …).
const RAW_COLOUR =
	/\b(?:bg|text|ring|outline|border)-(?:ink|white|black|neutral|primary|secondary|gray|slate|zinc|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)(?:-\d+)?\b/;

const classes = (el: Element) => el.className.split(/\s+/);

describe("chipClass", () => {
	it("uses the chip radius token and the shared base", () => {
		const cls = chipClass({ selected: false }).split(/\s+/);
		for (const c of [
			"inline-flex",
			"h-7",
			"max-w-full",
			"items-center",
			"gap-1.5",
			"rounded-chip",
			"text-sm",
			"font-semibold",
			"transition-[scale,box-shadow]",
			"duration-150",
			"ease-out",
			"focus-visible:outline-2",
			"focus-visible:outline-offset-2",
			"focus-visible:outline-focus",
			"active:scale-[.97]",
			"motion-reduce:transition-none",
			"px-2.5",
		])
			expect(cls).toContain(c);
		expect(cls).not.toContain("rounded-full");
	});

	it("uses semantic neutral tone by default and no raw palette colours", () => {
		const cls = chipClass({ selected: true });
		expect(cls).toContain("bg-subtle");
		expect(cls).toContain("text-content");
		expect(cls).toContain("hover:bg-contrast");
		expect(cls).not.toMatch(RAW_COLOUR);
	});

	it("lets a tone replace the neutral tone", () => {
		const cls = chipClass({ selected: false, tone: "bg-x text-y" });
		expect(cls).toContain("bg-x text-y");
		expect(cls).not.toContain("bg-subtle");
	});

	it("rings only the selected chip", () => {
		expect(chipClass({ selected: true })).toContain("ring-2 ring-content");
		expect(chipClass({ selected: false })).not.toContain("ring-2");
	});

	it("insets the leading side for an avatar", () => {
		const cls = chipClass({ selected: false, inset: "leading" }).split(/\s+/);
		expect(cls).toContain("pl-1");
		expect(cls).toContain("pr-2.5");
		expect(cls).not.toContain("px-2.5");
	});
});

describe("Chip", () => {
	it("renders a toggle button with aria-pressed", () => {
		render(<Chip selected={false}>Bug</Chip>);
		const chip = screen.getByRole("button", { name: "Bug" });
		expect(chip.getAttribute("type")).toBe("button");
		expect(chip.getAttribute("aria-pressed")).toBe("false");
		expect(chip.querySelector('[data-slot="chip-check"]')).toBeNull();
	});

	it("shows one hidden check when selected", () => {
		render(<Chip selected>Bug</Chip>);
		const chip = screen.getByRole("button", { name: "Bug" });
		expect(chip.getAttribute("aria-pressed")).toBe("true");
		const checks = chip.querySelectorAll('[data-slot="chip-check"]');
		expect(checks).toHaveLength(1);
		expect(checks[0]?.getAttribute("aria-hidden")).toBe("true");
	});

	it("renders the leading slot before a truncating label", () => {
		render(
			<Chip selected={false} leading={<i data-testid="lead" />}>
				Ana
			</Chip>,
		);
		const chip = screen.getByRole("button", { name: "Ana" });
		const label = chip.querySelector("span.truncate");
		expect(label?.textContent).toBe("Ana");
		expect(chip.firstElementChild).toBe(screen.getByTestId("lead"));
	});

	it("passes className, tabIndex and handlers through", () => {
		const onClick = vi.fn();
		const onFocus = vi.fn();
		render(
			<Chip
				selected={false}
				className="self-start"
				tabIndex={-1}
				onClick={onClick}
				onFocus={onFocus}
			>
				Bug
			</Chip>,
		);
		const chip = screen.getByRole("button", { name: "Bug" });
		expect(classes(chip)).toContain("self-start");
		expect(classes(chip)).toContain("rounded-chip");
		expect(chip.getAttribute("tabindex")).toBe("-1");
		fireEvent.focus(chip);
		fireEvent.click(chip);
		expect(onFocus).toHaveBeenCalledOnce();
		expect(onClick).toHaveBeenCalledOnce();
	});
});
