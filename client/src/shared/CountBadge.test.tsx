import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CountBadge } from "./CountBadge";

afterEach(cleanup);

describe("CountBadge", () => {
	it("renders nothing for zero", () => {
		const { container } = render(<CountBadge count={0} label="0 things" />);
		expect(container.textContent).toBe("");
	});

	it("caps the visible count and keeps the full label", () => {
		render(<CountBadge count={12} max={9} label="12 unread notifications" />);
		const badge = screen.getByLabelText("12 unread notifications");
		expect(badge.textContent).toBe("9+");
		expect(badge.className).toContain("bg-white");
		expect(badge.className).toContain("text-neutral-700");
		expect(badge.className).not.toContain("bg-error-500");
	});
});
