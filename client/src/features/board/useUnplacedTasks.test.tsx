import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "../../api";
import { ToastHost } from "../../shared/Toast";
import { ToastProvider } from "../../shared/ToastContext";
import type { Column } from "../../types";
import { useUnplacedTasks } from "./useUnplacedTasks";

interface Props {
	workspaceId: number | null;
	columns: Column[] | null;
}

const stream = {
	connectionRevision: 1,
	subscribeTrackerEvents: () => () => {},
	subscribeCardEvents: () => () => {},
};

function Hook({ workspaceId, columns }: Props) {
	useUnplacedTasks(workspaceId, { ...stream, columns });
	return null;
}

const page = (props: Props | null) => (
	<ToastProvider>
		{props && <Hook {...props} />}
		<ToastHost />
	</ToastProvider>
);

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

// The rest of the hook is tested in BoardPageSurface.unplaced.test.tsx.
it.each([
	["staying", { workspaceId: 7, columns: [] }, true],
	["leaving the page", null, false],
	["switching to List", { workspaceId: null, columns: [] }, false],
	["switching workspace", { workspaceId: 8, columns: null }, false],
])("says that a load failed only while it is wanted: %s (#490)", async (_name, next, told) => {
	let fail: (error: Error) => void = () => {};
	vi.spyOn(api, "listWorkItems").mockReturnValue(
		new Promise((_resolve, reject) => {
			fail = reject;
		}),
	);
	const { rerender } = render(page({ workspaceId: 7, columns: [] }));
	await act(async () => rerender(page(next)));
	await act(async () => fail(new Error("Offline")));
	expect(
		screen.queryByText("Couldn't load tasks without a column.") !== null,
	).toBe(told);
});
