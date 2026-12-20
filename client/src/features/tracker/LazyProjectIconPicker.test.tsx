import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createLazyProjectIconPicker } from "./LazyProjectIconPicker";
import type { ProjectIconPickerProps } from "./ProjectIconPicker";

afterEach(cleanup);

function FakePicker({ onClose }: ProjectIconPickerProps) {
	return (
		<button type="button" onClick={onClose}>
			fake picker
		</button>
	);
}

const loaded = { default: FakePicker };

function props() {
	return {
		id: "picker",
		value: null,
		onSelect: vi.fn(),
		onRemove: vi.fn(),
		onClose: vi.fn(),
	};
}

describe("LazyProjectIconPicker", () => {
	it("shows a loading status, then the picker without an alert", async () => {
		const Picker = createLazyProjectIconPicker(() => Promise.resolve(loaded));
		render(<Picker {...props()} />);
		expect(screen.getByRole("status").textContent).toBe("Loading icons…");
		expect(await screen.findByText("fake picker")).toBeTruthy();
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("contains a failed load in a local alert and focuses Try again", async () => {
		const Picker = createLazyProjectIconPicker(() =>
			Promise.reject(new Error("chunk failed")),
		);
		render(<Picker {...props()} />);
		const alert = await screen.findByRole("alert");
		expect(alert.textContent).toContain(
			"Couldn't load icons. Check your connection and try again.",
		);
		const retry = screen.getByRole("button", { name: "Try again" });
		await waitFor(() => expect(document.activeElement).toBe(retry));
	});

	it("retries after a failure and shows the picker once the load succeeds", async () => {
		const load = vi
			.fn()
			.mockRejectedValueOnce(new Error("chunk failed"))
			.mockResolvedValue(loaded);
		const Picker = createLazyProjectIconPicker(load);
		render(<Picker {...props()} />);
		fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
		expect(await screen.findByText("fake picker")).toBeTruthy();
		expect(load).toHaveBeenCalledTimes(2);
	});

	it("closes from the alert button and on Escape without reaching the document", async () => {
		const Picker = createLazyProjectIconPicker(() =>
			Promise.reject(new Error("chunk failed")),
		);
		const p = props();
		const documentEscape = vi.fn();
		const onDocKey = (e: KeyboardEvent) => {
			if (e.key === "Escape" && !e.defaultPrevented) documentEscape();
		};
		document.addEventListener("keydown", onDocKey);
		try {
			render(<Picker {...p} />);
			const tryAgain = await screen.findByRole("button", { name: "Try again" });
			fireEvent.keyDown(tryAgain, { key: "Escape" });
			expect(p.onClose).toHaveBeenCalledTimes(1);
			expect(documentEscape).not.toHaveBeenCalled();
			fireEvent.click(
				screen.getByRole("button", { name: "Close icon picker" }),
			);
			expect(p.onClose).toHaveBeenCalledTimes(2);
		} finally {
			document.removeEventListener("keydown", onDocKey);
		}
	});

	it("reuses a successful load for the next mount", async () => {
		const load = vi.fn().mockResolvedValue(loaded);
		const Picker = createLazyProjectIconPicker(load);
		const first = render(<Picker {...props()} />);
		await screen.findByText("fake picker");
		first.unmount();
		render(<Picker {...props()} />);
		expect(screen.getByText("fake picker")).toBeTruthy();
		expect(screen.queryByRole("status")).toBeNull();
		expect(load).toHaveBeenCalledTimes(1);
	});
});
