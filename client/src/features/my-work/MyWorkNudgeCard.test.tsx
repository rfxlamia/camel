import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
	value: {
		count: 5 as number | null,
		nudge: {
			overdue: 0,
			dueSoon: 3,
			firstDue: "2026-12-11",
			lastDue: "2026-12-11",
		} as {
			overdue: number;
			dueSoon: number;
			firstDue: string | null;
			lastDue: string | null;
		} | null,
	},
}));
vi.mock("./MyWorkCount", () => ({ useMyWorkNudge: () => state.value }));

import { DISMISS_KEY, MyWorkNudgeCard } from "./MyWorkNudgeCard";

function renderCard() {
	return render(
		<MemoryRouter initialEntries={["/board"]}>
			<Routes>
				<Route path="/board" element={<MyWorkNudgeCard />} />
				<Route path="/my-work" element={<p>My Work page</p>} />
			</Routes>
		</MemoryRouter>,
	);
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(new Date(2026, 11, 8, 10, 0));
	localStorage.clear();
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	state.value = {
		count: 5,
		nudge: {
			overdue: 0,
			dueSoon: 3,
			firstDue: "2026-12-11",
			lastDue: "2026-12-11",
		},
	};
});

describe("MyWorkNudgeCard", () => {
	it("shows the camel and the progress line, linking to My Work", () => {
		renderCard();
		expect(screen.getByRole("img", { name: "Camel" })).toBeTruthy();
		const link = screen.getByRole("link", {
			name: /3 tasks due Friday\. You're on track\./,
		});
		fireEvent.click(link);
		expect(screen.getByText("My Work page")).toBeTruthy();
	});

	it("stays hidden when there is nothing to say", () => {
		state.value = { count: 0, nudge: null };
		renderCard();
		expect(screen.queryByRole("link")).toBeNull();
		expect(screen.queryByRole("img", { name: "Camel" })).toBeNull();
	});

	it("hides for the rest of today on Not now without navigating", () => {
		const view = renderCard();
		fireEvent.click(screen.getByRole("button", { name: "Not now" }));
		expect(screen.queryByRole("link")).toBeNull();
		expect(screen.queryByText("My Work page")).toBeNull();
		expect(localStorage.getItem(DISMISS_KEY)).toBe("2026-12-08");
		view.unmount();
		renderCard();
		expect(screen.queryByRole("link")).toBeNull();
	});

	it("comes back on another day", () => {
		localStorage.setItem(DISMISS_KEY, "2026-12-07");
		renderCard();
		expect(screen.getByRole("link", { name: /You're on track/ })).toBeTruthy();
	});
});
