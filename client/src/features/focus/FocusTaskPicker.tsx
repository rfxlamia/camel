import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { api } from "../../api";
import type { MyWorkItem } from "../../shared/myWorkTypes";
import { Input } from "../../shared/ui";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { type SearchResult, useSearchResults } from "../search";
import {
	moveFocusWithArrows,
	type PickerRow,
	PickerStatus,
	TaskRows,
} from "./FocusTaskRows";
import { useFocusTaskChoice } from "./useFocusTaskChoice";

const LOAD_ERROR =
	"Couldn't load your tasks. Check your connection and try again.";
const SEARCH_ERROR =
	"Couldn't search tasks. Check your connection and try again.";
const SEARCH_MAX_LENGTH = 120;

const retryClass =
	"inline-flex h-9 items-center rounded-full border border-neutral-300 bg-white px-3 text-sm font-medium text-primary-700 shadow-sm transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 motion-reduce:transition-none";

type ListState =
	| { status: "loading" }
	| { status: "error" }
	| { status: "ready"; rows: PickerRow[] };

function fromMyWork(item: MyWorkItem): PickerRow {
	return {
		rowKey: `${item.columnId}-${item.id}`,
		id: item.id,
		columnId: item.columnId ?? null,
		title: item.title,
		taskKey: item.key ?? null,
	};
}

function fromSearch(results: SearchResult[]): PickerRow[] {
	return results.flatMap((result) =>
		result.kind === "task" && result.columnId !== undefined
			? [
					{
						rowKey: `${result.columnId}-${result.targetId}`,
						id: result.targetId,
						columnId: result.columnId,
						title: result.title,
						taskKey: null,
					},
				]
			: [],
	);
}

function useMyOpenTasks(workspaceId: number | null) {
	const [state, setState] = useState<ListState>({ status: "loading" });
	const [attempt, setAttempt] = useState(0);

	// biome-ignore lint/correctness/useExhaustiveDependencies: attempt is the Retry refetch trigger.
	useEffect(() => {
		if (workspaceId === null) return;
		let active = true;
		setState({ status: "loading" });
		api
			.listMyWork({ scope: "active", workspaceId })
			.then((response) => {
				if (active) {
					setState({ status: "ready", rows: response.items.map(fromMyWork) });
				}
			})
			.catch(() => {
				if (active) setState({ status: "error" });
			});
		return () => {
			active = false;
		};
	}, [workspaceId, attempt]);

	const retry = useCallback(() => setAttempt((n) => n + 1), []);
	return { state, retry };
}

export type FocusTaskPickerProps = {
	/** Called once the picked task is the one in focus. */
	onPicked?: () => void;
	/** Put the cursor in the search box on open (picker opened on purpose). */
	autoFocusSearch?: boolean;
	/**
	 * Told whether a pick is in flight or its "Switch focus?" prompt is open,
	 * so the page can keep this picker mounted while a session another tab
	 * started is adopted. Pass a stable callback.
	 */
	onHoldChange?: (hold: boolean) => void;
};

const noop = () => undefined;

export default function FocusTaskPicker({
	onPicked = noop,
	autoFocusSearch = false,
	onHoldChange,
}: FocusTaskPickerProps) {
	const { activeWorkspaceId } = useWorkspace();
	const { choose, pending, dialog } = useFocusTaskChoice({
		onOpened: onPicked,
	});
	const { state, retry } = useMyOpenTasks(activeWorkspaceId);
	const [query, setQuery] = useState("");
	const search = useSearchResults(true, activeWorkspaceId, query);
	const boxRef = useRef<HTMLInputElement>(null);
	const listRef = useRef<HTMLDivElement>(null);
	const searching = query.trim() !== "";
	const hold = pending || dialog !== null;

	// Layout effect, so the page drops the hold before paint after a pick.
	useLayoutEffect(() => {
		if (!onHoldChange) return;
		onHoldChange(hold);
		return () => onHoldChange(false);
	}, [onHoldChange, hold]);

	useEffect(() => {
		if (autoFocusSearch) boxRef.current?.focus();
	}, [autoFocusSearch]);

	const pick = useCallback(
		(row: PickerRow) => void choose(row.columnId, row.id),
		[choose],
	);

	const searchRows = fromSearch(search.rows);

	return (
		<>
			<section
				aria-labelledby="focus-picker-title"
				className="w-full max-w-lg"
				onKeyDown={(event) =>
					moveFocusWithArrows(event, boxRef.current, listRef.current)
				}
			>
				<h1
					id="focus-picker-title"
					className="text-balance text-center text-lg font-medium text-neutral-900 md:text-xl"
				>
					What do you want to focus on?
				</h1>
				<Input
					ref={boxRef}
					variant="toolbar"
					type="search"
					aria-label="Search tasks"
					placeholder="Search tasks…"
					maxLength={SEARCH_MAX_LENGTH}
					value={query}
					onChange={(event) => setQuery(event.target.value)}
					className="mt-8 w-full"
				/>
				<div ref={listRef} className="mt-6">
					{searching ? (
						search.loading ? (
							<PickerStatus>Searching…</PickerStatus>
						) : search.error ? (
							<PickerStatus>{SEARCH_ERROR}</PickerStatus>
						) : searchRows.length === 0 ? (
							<PickerStatus>No tasks match. Try another search.</PickerStatus>
						) : (
							<TaskRows rows={searchRows} disabled={pending} onPick={pick} />
						)
					) : state.status === "loading" ? (
						<PickerStatus>Loading your tasks…</PickerStatus>
					) : state.status === "error" ? (
						<div className="flex flex-col items-center gap-4">
							<PickerStatus>{LOAD_ERROR}</PickerStatus>
							<button type="button" onClick={retry} className={retryClass}>
								Retry
							</button>
						</div>
					) : state.rows.length === 0 ? (
						<PickerStatus>No open tasks assigned to you.</PickerStatus>
					) : (
						<>
							<h2 className="px-3 text-xs font-medium text-neutral-500">
								Assigned to you
							</h2>
							<TaskRows rows={state.rows} disabled={pending} onPick={pick} />
						</>
					)}
				</div>
			</section>
			{dialog}
		</>
	);
}
