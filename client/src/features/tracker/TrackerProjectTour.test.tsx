import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The real library runs; only one test makes the start fail.
const { failStart } = vi.hoisted(() => ({ failStart: { now: false } }));
vi.mock("driver.js", async (importOriginal) => {
	const actual = await importOriginal<typeof import("driver.js")>();
	return {
		...actual,
		driver: (...args: Parameters<typeof actual.driver>) => {
			if (failStart.now) throw new Error("no tour");
			return actual.driver(...args);
		},
	};
});

import { TrackerProjectTour } from "./TrackerProjectTour";

const TITLES = [
	"Three views of the same tasks",
	"Phases and milestones",
	"Project settings",
];

function Host({
	running = true,
	phases = true,
	settings = true,
	...props
}: {
	running?: boolean;
	phases?: boolean;
	settings?: boolean;
	onEnd: () => void;
	onFailed: () => void;
}) {
	return (
		<>
			<main id="main-content" tabIndex={-1}>
				<div data-tour="views">Views</div>
				{phases && (
					<button type="button" data-tour="add-phase">
						Add phase
					</button>
				)}
				{settings && (
					<button type="button" data-tour="settings">
						Settings
					</button>
				)}
			</main>
			{running && <TrackerProjectTour canManage {...props} />}
		</>
	);
}

function renderTour(props: { phases?: boolean; settings?: boolean } = {}) {
	const spies = { onEnd: vi.fn(), onFailed: vi.fn() };
	const view = render(<Host {...spies} {...props} />);
	return {
		...spies,
		stop: () => view.rerender(<Host {...spies} {...props} running={false} />),
		update: (next: { settings?: boolean }) =>
			view.rerender(<Host {...spies} {...props} {...next} />),
	};
}

/** Driver.js acts on keyup, for keys whose keydown it saw. */
function press(key: string) {
	const target = document.activeElement ?? document.body;
	fireEvent.keyDown(target, { key });
	fireEvent.keyUp(target, { key });
}
const atStep = async (step: number) => {
	const popover = await screen.findByRole("dialog", {
		name: TITLES[step - 1],
	});
	await waitFor(() =>
		expect(popover.textContent).toContain(`Step ${step} of 3`),
	);
	return popover;
};
const click = (name: string) =>
	fireEvent.click(screen.getByRole("button", { name }));
const settle = () => act(() => new Promise((done) => setTimeout(done, 30)));

function expectNoTour() {
	expect(document.querySelector(".driver-popover")).toBeNull();
	expect(document.querySelector(".driver-overlay")).toBeNull();
	expect(document.body.classList.contains("driver-active")).toBe(false);
}

// Without motion a step is ready at once; see "moves with Next" for motion.
function setReducedMotion(matches: boolean) {
	vi.spyOn(window, "matchMedia").mockReturnValue({
		matches,
	} as MediaQueryList);
}
beforeEach(() => setReducedMotion(true));

afterEach(() => {
	vi.restoreAllMocks();
	failStart.now = false;
	cleanup();
	expectNoTour();
});

describe("TrackerProjectTour", () => {
	it("walks through three steps with the arrow keys", async () => {
		const { onEnd } = renderTour();
		const popover = await atStep(1);
		expect(popover.contains(document.activeElement)).toBe(true);
		expect(popover.textContent).toMatch(/Board.*List.*Timeline/);
		// Keyboard and pointer cannot use the control behind the tour.
		expect(
			document
				.querySelector('[data-tour="views"]')
				?.classList.contains("driver-no-interaction"),
		).toBe(true);
		press("ArrowRight");
		expect((await atStep(2)).textContent).toMatch(
			/phases in the List and milestones on the Timeline/,
		);
		press("ArrowRight");
		await atStep(3);
		press("ArrowLeft");
		await atStep(2);
		expect(onEnd).not.toHaveBeenCalled();
	});

	it("moves with Next and Back and ends with Done, with motion", async () => {
		setReducedMotion(false);
		const { onEnd } = renderTour();
		await atStep(1);
		click("Next");
		await atStep(2);
		click("Back");
		await atStep(1);
		click("Next");
		await atStep(2);
		click("Next");
		await atStep(3);
		click("Done");
		await waitFor(() => expect(onEnd).toHaveBeenCalledTimes(1));
		expectNoTour();
		expect(document.activeElement?.textContent).toBe("Settings");
	});

	it.each(
		[1, 2, 3].flatMap((step) => [
			[step, "Escape", () => press("Escape")] as const,
			[step, "Close", () => click("Close tour")] as const,
		]),
	)("closes at step %i with %s and returns focus", async (step, _, close) => {
		const { onEnd, onFailed } = renderTour();
		await atStep(1);
		for (let next = 2; next <= step; next++) {
			press("ArrowRight");
			await atStep(next);
		}
		close();
		await waitFor(() => expect(onEnd).toHaveBeenCalledTimes(1));
		expectNoTour();
		expect(document.activeElement?.textContent).toBe("Settings");
		await settle();
		expect(document.activeElement?.textContent).toBe("Settings");
		expect(onFailed).not.toHaveBeenCalled();
	});

	it("returns focus to the main region when the settings button is gone", async () => {
		const { onEnd, update } = renderTour();
		await atStep(1);
		update({ settings: false });
		press("Escape");
		await waitFor(() => expect(onEnd).toHaveBeenCalledTimes(1));
		expect(document.activeElement?.id).toBe("main-content");
	});

	it("goes on when a step has nothing to point at", async () => {
		renderTour({ phases: false });
		await atStep(1);
		press("ArrowRight");
		expect((await atStep(2)).textContent).toMatch(/phases in the List/);
		press("ArrowRight");
		await atStep(3);
	});

	it("goes away without ending when it is removed while running", async () => {
		const { onEnd, onFailed, stop } = renderTour();
		await atStep(1);
		press("ArrowRight");
		await atStep(2);
		stop();
		expectNoTour();
		await settle();
		expect(onEnd).not.toHaveBeenCalled();
		expect(onFailed).not.toHaveBeenCalled();
	});

	it("never appears when it is removed while loading", async () => {
		const { onEnd, onFailed, stop } = renderTour();
		stop();
		await settle();
		expectNoTour();
		expect(onEnd).not.toHaveBeenCalled();
		expect(onFailed).not.toHaveBeenCalled();
	});

	describe("with another dialog", () => {
		/** Stands in for the search palette, which a shortcut opens anywhere. */
		function openPalette() {
			const palette = document.createElement("dialog");
			const input = document.createElement("input");
			palette.append(input);
			document.body.append(palette);
			palette.showModal();
			input.focus();
			return input;
		}
		afterEach(() => {
			for (const dialog of document.querySelectorAll("body > dialog"))
				dialog.remove();
		});

		it("ends when one opens over it and leaves the focus there", async () => {
			const { onEnd } = renderTour();
			await atStep(1);
			press("ArrowRight");
			await atStep(2);
			const input = openPalette();
			await waitFor(() => expect(onEnd).toHaveBeenCalledTimes(1));
			expectNoTour();
			press("ArrowRight");
			await settle();
			expectNoTour();
			expect(document.activeElement).toBe(input);
			expect(onEnd).toHaveBeenCalledTimes(1);
		});

		it("does not start over one that opened while it loaded", async () => {
			const { onEnd, onFailed } = renderTour();
			const input = openPalette();
			await waitFor(() => expect(onEnd).toHaveBeenCalledTimes(1));
			await settle();
			expectNoTour();
			expect(document.activeElement).toBe(input);
			expect(onEnd).toHaveBeenCalledTimes(1);
			expect(onFailed).not.toHaveBeenCalled();
		});

		it("goes on when focus moves outside any dialog", async () => {
			const { onEnd } = renderTour();
			await atStep(1);
			press("Tab");
			document.getElementById("main-content")?.focus();
			await settle();
			await atStep(1);
			expect(onEnd).not.toHaveBeenCalled();
		});
	});

	it("runs once under StrictMode", async () => {
		const onEnd = vi.fn();
		render(
			<StrictMode>
				<Host onEnd={onEnd} onFailed={vi.fn()} />
			</StrictMode>,
		);
		await atStep(1);
		await settle();
		expect(document.querySelectorAll(".driver-popover")).toHaveLength(1);
		press("Escape");
		await waitFor(() => expect(onEnd).toHaveBeenCalledTimes(1));
	});

	it("reports a tour that cannot start", async () => {
		failStart.now = true;
		const { onEnd, onFailed } = renderTour();
		await waitFor(() => expect(onFailed).toHaveBeenCalledTimes(1));
		expect(onEnd).not.toHaveBeenCalled();
	});
});
