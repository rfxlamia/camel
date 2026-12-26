// The Epic picker of Planning (#602).
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { useRef } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ user: { id: 3 }, activeWorkspaceId: 7 }),
}));

import { makeEpic } from "../../shared/trackerFixtures.test-support";
import { EpicFilter } from "./EpicFilter";
import type { TrackerEpic, TrackerVocabulary } from "./trackerTypes";
import { usePlanningFilter } from "./usePlanningFilter";

const all = [
	makeEpic({ id: 40, key: "RW-40", title: "Prep Opening", state: "done" }),
	makeEpic({ id: 41, key: "RW-41", title: "Legalitas" }),
	makeEpic({ id: 42, key: "RW-42", title: "Operasional" }),
	makeEpic({ id: 43, key: "RW-43", title: "Marketing" }),
];
const onOpen = vi.fn();
const onCreate = vi.fn();
const onManage = vi.fn();
const reload = vi.fn();

function Harness({
	epics,
	loaded = true,
	failed = false,
}: {
	epics: TrackerEpic[];
	loaded?: boolean;
	failed?: boolean;
}) {
	const triggerRef = useRef<HTMLButtonElement>(null);
	const filter = usePlanningFilter(
		1,
		{ epics, loaded },
		{
			statuses: [{ id: 1 } as TrackerVocabulary],
			people: { people: [], loaded: true },
		},
	);
	return (
		<EpicFilter
			epics={{ epics, loaded, failed, reload }}
			filter={filter}
			triggerRef={triggerRef}
			onOpen={onOpen}
			onCreate={onCreate}
			onManage={onManage}
		/>
	);
}

const show = (props: Partial<Parameters<typeof Harness>[0]> = {}, url = "/") =>
	render(<Harness epics={all} {...props} />, {
		wrapper: ({ children }) => (
			<MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>
		),
	});
const trigger = () => screen.getByRole("button", { name: /^Filter by epic/ });
async function openPicker() {
	fireEvent.click(trigger());
	const search = await screen.findByLabelText("Search epics");
	await waitFor(() => expect(document.activeElement).toBe(search));
	return search;
}
const names = () =>
	screen.getAllByRole("checkbox").map((box) => box.getAttribute("aria-label"));
const box = (name: RegExp | string) => screen.getByRole("checkbox", { name });

beforeEach(() => localStorage.clear());
afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe("EpicFilter", () => {
	it("lists every Epic once: Recent first, Done last", async () => {
		localStorage.setItem("recentEpics:3:7:1", "[43]");
		show();
		await openPicker();
		expect(names()).toEqual([
			"All epics",
			"No epic",
			"Marketing, RW-43",
			"Legalitas, RW-41",
			"Operasional, RW-42",
			"Prep Opening, RW-40, Done",
		]);
		const recent = screen.getByRole("list", { name: "Recent" });
		expect(within(recent).getAllByRole("checkbox")).toHaveLength(1);
	});

	it("has no Recent before one was chosen, and keeps the rows still", async () => {
		show();
		await openPicker();
		const before = names();
		fireEvent.click(box(/Operasional/));
		expect(screen.queryByRole("list", { name: "Recent" })).toBeNull();
		expect(names()).toEqual(before);
	});

	it.each([
		["legal", ["Legalitas, RW-41"]],
		[" rw-43 ", ["Marketing, RW-43"]],
	])("searches for %s", async (query, found) => {
		show();
		fireEvent.change(await openPicker(), { target: { value: query } });
		expect(names()).toEqual(found);
	});

	it("says what is chosen", async () => {
		show();
		expect(trigger().textContent).toBe("All epics");
		await openPicker();
		fireEvent.click(box(/Legalitas/));
		expect(trigger().textContent).toBe("Legalitas");
		fireEvent.click(box(/Marketing/));
		expect(trigger().textContent).toBe("2 epics");
		fireEvent.click(box("All epics"));
		expect(trigger().textContent).toBe("All epics");
		fireEvent.click(box("No epic"));
		expect(trigger().textContent).toBe("No epic");
	});

	it("clears from beside the trigger", () => {
		show({}, "/?epic=41,42");
		fireEvent.click(screen.getByRole("button", { name: "Clear epic filter" }));
		expect(trigger().textContent).toBe("All epics");
		expect(document.activeElement).toBe(trigger());
	});

	it("tells no match and no Epics apart, and offers New epic", async () => {
		const { unmount } = show();
		fireEvent.change(await openPicker(), { target: { value: "zzz" } });
		screen.getByText("No epics match “zzz”.");
		screen.getByRole("button", { name: "New epic" });
		unmount();
		show({ epics: [] });
		await openPicker();
		screen.getByText(
			"No epics yet. An epic gathers the tasks behind one outcome.",
		);
		fireEvent.click(screen.getByRole("button", { name: "New epic" }));
		expect(onCreate).toHaveBeenCalledOnce();
	});

	it("offers another try when the Epics did not load", async () => {
		show({ epics: [], loaded: false, failed: true });
		await openPicker();
		fireEvent.click(screen.getByRole("button", { name: "Try again" }));
		expect(reload).toHaveBeenCalledOnce();
	});

	it("moves between rows with the arrow keys and leaves one Tab stop", async () => {
		show();
		const search = await openPicker();
		const press = (key: string) =>
			fireEvent.keyDown(document.activeElement as Element, { key });
		press("ArrowDown");
		expect(document.activeElement).toBe(box("All epics"));
		press("ArrowDown");
		press("ArrowDown");
		expect(document.activeElement).toBe(box(/Legalitas/));
		const stops = screen
			.getAllByRole("checkbox")
			.filter((el) => (el as HTMLElement).tabIndex === 0);
		expect(stops).toEqual([box(/Legalitas/)]);
		press("End");
		expect(document.activeElement).toBe(box(/Prep Opening/));
		press("Home");
		press("ArrowUp");
		expect(document.activeElement).toBe(search);
	});

	it("opens an Epic from its own button, closed and with focus on the trigger", async () => {
		show();
		await openPicker();
		onOpen.mockImplementation(() =>
			expect(document.activeElement).toBe(trigger()),
		);
		fireEvent.click(
			screen.getByRole("button", { name: "Open details of RW-41" }),
		);
		expect(onOpen).toHaveBeenCalledExactlyOnceWith(41);
		expect(screen.queryByRole("checkbox")).toBeNull();
		expect(trigger().textContent).toBe("All epics");
	});

	it("closes on Escape, and on Tab past its end", async () => {
		show();
		await openPicker();
		fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
		expect(screen.queryByLabelText("Search epics")).toBeNull();
		expect(document.activeElement).toBe(trigger());
		await openPicker();
		const manage = screen.getByRole("button", { name: "Manage epics" });
		manage.focus();
		fireEvent.keyDown(manage, { key: "Tab" });
		expect(screen.queryByLabelText("Search epics")).toBeNull();
		expect(document.activeElement).toBe(trigger());
	});

	it("keeps the focus when the row under it goes away", async () => {
		const { rerender } = show();
		const search = await openPicker();
		box(/Marketing/).focus();
		rerender(<Harness epics={all.slice(0, 3)} />);
		await waitFor(() => expect(document.activeElement).toBe(search));
	});
});
