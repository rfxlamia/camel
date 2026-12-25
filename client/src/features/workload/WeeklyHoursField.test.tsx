import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WeeklyHoursField } from "./WeeklyHoursField";

const field = (minutes: number | null, onSave = vi.fn()) => (
	<WeeklyHoursField name="Ana" minutes={minutes} canEdit onSave={onSave} />
);
const input = () =>
	screen.getByLabelText("Weekly hours for Ana") as HTMLInputElement;
const save = () =>
	screen.getByRole("button", {
		name: "Save hours for Ana",
	}) as HTMLButtonElement;

describe("WeeklyHoursField", () => {
	afterEach(cleanup);

	it("follows a newer stored value, so Save cannot write the old one back", () => {
		const { rerender } = render(field(600));
		rerender(field(1200));
		expect(input().value).toBe("20");
		expect(save().disabled).toBe(true);
	});

	it("keeps the typed value while the stored one is unchanged", () => {
		const { rerender } = render(field(600));
		fireEvent.change(input(), { target: { value: "12" } });
		rerender(field(600));
		expect(input().value).toBe("12");
	});

	it("shows what the reload after its own save returned", async () => {
		let finish = () => {};
		const onSave = vi.fn(
			() => new Promise<void>((resolve) => (finish = resolve)),
		);
		const { rerender } = render(field(600, onSave));
		fireEvent.change(input(), { target: { value: "12" } });
		fireEvent.click(save());
		// Someone else saved 30 h between the write and the reload.
		rerender(field(1800, onSave));
		finish();
		await waitFor(() => expect(save().textContent).toBe("Save"));
		expect(input().value).toBe("30");
	});
});
