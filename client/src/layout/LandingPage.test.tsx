import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import LandingPage from "./LandingPage";

function Destination() {
	return <p>At {useLocation().pathname}</p>;
}

function renderPage() {
	return render(
		<MemoryRouter initialEntries={["/"]}>
			<Routes>
				<Route path="/" element={<LandingPage />} />
				<Route path="/login" element={<Destination />} />
				<Route path="/signup" element={<Destination />} />
			</Routes>
		</MemoryRouter>,
	);
}

function revealed(container: HTMLElement) {
	return Array.from(container.querySelectorAll<HTMLElement>(".reveal"));
}

type ObserverCallback = (
	entries: Array<{ isIntersecting: boolean; target: Element }>,
) => void;

/** Captures the page's IntersectionObserver so tests can drive it. */
function stubObserver() {
	const observer = {
		callback: null as ObserverCallback | null,
		observe: vi.fn(),
		unobserve: vi.fn(),
		disconnect: vi.fn(),
	};
	const constructed = vi.fn();
	class FakeIntersectionObserver {
		constructor(callback: ObserverCallback) {
			constructed();
			observer.callback = callback;
		}
		observe = observer.observe;
		unobserve = observer.unobserve;
		disconnect = observer.disconnect;
	}
	vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
	return { observer, constructed };
}

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe("LandingPage", () => {
	it("shows the hero and in-page navigation", () => {
		renderPage();

		expect(
			screen.getByRole("heading", {
				level: 1,
				name: "Move the work forward, calmly.",
			}),
		).toBeTruthy();
		for (const [name, href] of [
			["Features", "#features"],
			["Agentic", "#agent"],
			["Practices", "#practices"],
		]) {
			expect(screen.getByRole("link", { name }).getAttribute("href")).toBe(
				href,
			);
		}
	});

	it.each([
		"Get started",
		"Create your board",
		"Get started — it's free",
	])("sends %s to sign-up", (name) => {
		renderPage();

		fireEvent.click(screen.getByRole("button", { name }));

		expect(screen.getByText("At /signup")).toBeTruthy();
	});

	it.each([0, 1, 2])("sends sign-in button %i to login", (index) => {
		renderPage();
		const buttons = screen.getAllByRole("button", { name: "Sign in" });
		expect(buttons).toHaveLength(3);

		fireEvent.click(buttons[index]);

		expect(screen.getByText("At /login")).toBeTruthy();
	});

	it("reveals everything at once under reduced motion", () => {
		const { constructed } = stubObserver();
		vi.stubGlobal(
			"matchMedia",
			vi.fn((media: string) => ({
				matches: media === "(prefers-reduced-motion: reduce)",
				media,
			})),
		);

		const { container } = renderPage();

		const sections = revealed(container);
		expect(sections.length).toBeGreaterThan(0);
		expect(sections.every((el) => el.classList.contains("is-visible"))).toBe(
			true,
		);
		expect(constructed).not.toHaveBeenCalled();
	});

	it("reveals everything when IntersectionObserver is unavailable", () => {
		vi.stubGlobal("IntersectionObserver", undefined);

		const { container } = renderPage();

		expect(
			revealed(container).every((el) => el.classList.contains("is-visible")),
		).toBe(true);
	});

	it("reveals sections as they scroll into view", () => {
		const { observer } = stubObserver();
		const { container, unmount } = renderPage();
		const sections = revealed(container);

		expect(observer.observe).toHaveBeenCalledTimes(sections.length);
		expect(sections.some((el) => el.classList.contains("is-visible"))).toBe(
			false,
		);

		const [first, second] = sections;
		act(() => {
			observer.callback?.([
				{ isIntersecting: true, target: first },
				{ isIntersecting: false, target: second },
			]);
		});

		expect(first.classList.contains("is-visible")).toBe(true);
		expect(second.classList.contains("is-visible")).toBe(false);
		expect(observer.unobserve).toHaveBeenCalledWith(first);
		expect(observer.unobserve).not.toHaveBeenCalledWith(second);

		unmount();
		expect(observer.disconnect).toHaveBeenCalled();
	});
});
