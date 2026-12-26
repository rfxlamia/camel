import { Plus } from "lucide-react";
import {
	type KeyboardEvent,
	type RefObject,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import { buttonGhostClass } from "../../shared/atomClasses";
import { Input } from "../../shared/ui";
import { useAnchoredPopover } from "../../shared/useAnchoredPopover";
import {
	EpicDetailsButton,
	EpicListMessage,
	EpicMark,
	findEpics,
} from "./EpicList";
import { EPIC_STATES } from "./epicState";
import type { TrackerEpic } from "./trackerTypes";
import type { PlanningFilter } from "./usePlanningFilter";
import type { ProjectEpics } from "./useProjectEpics";

export interface EpicFilterProps {
	epics: Pick<ProjectEpics, "epics" | "loaded" | "failed" | "reload">;
	filter: PlanningFilter;
	/** Has the focus when one of the three below is called. */
	triggerRef: RefObject<HTMLButtonElement | null>;
	onOpen: (epicId: number) => void;
	onCreate: () => void;
	onManage: () => void;
}

const rowClass =
	"flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 px-2 py-2 text-content text-sm any-pointer-coarse:min-h-11";

/** The list under the trigger: search, choose, and open details. */
export function EpicFilterPicker({
	epics,
	filter,
	triggerRef,
	onOpen,
	onCreate,
	onManage,
	onClose,
}: EpicFilterProps & { onClose: () => void }) {
	const id = useId();
	const panelRef = useRef<HTMLDivElement>(null);
	const searchRef = useRef<HTMLInputElement>(null);
	const [query, setQuery] = useState("");
	/** The row in the Tab order. */
	const [current, setCurrent] = useState("all");
	/** As it was on opening, so that no row moves while choosing. */
	const [recentIds] = useState(filter.recent);
	const style = useAnchoredPopover({
		open: true,
		anchorRef: triggerRef,
		popoverRef: panelRef,
		onClose: (reason) => {
			if (reason === "escape") triggerRef.current?.focus();
			onClose();
		},
		fallbackWidth: 400,
		fallbackHeight: 440,
	});
	const placed = style.visibility === "visible";
	useEffect(() => {
		if (placed) searchRef.current?.focus();
	}, [placed]);
	// A live update can take the row that has the focus.
	useLayoutEffect(() => {
		if (placed && document.activeElement === document.body) {
			searchRef.current?.focus();
		}
	});

	const searching = query.trim() !== "";
	const found = findEpics(epics.epics, query);
	const recent = searching
		? []
		: recentIds.flatMap((id) => found.find((epic) => epic.id === id) ?? []);
	const others = found.filter((epic) => !recent.includes(epic));
	const rows = [
		...(searching ? [] : ["all", "none"]),
		...[...recent, ...others].map((epic) => String(epic.id)),
	];
	const tabStop = rows.includes(current) ? current : rows[0];
	const tabIndex = (row: string) => (row === tabStop ? 0 : -1);

	const leaveFor = (action: () => void) => {
		triggerRef.current?.focus();
		onClose();
		action();
	};

	const onKeyDown = (event: KeyboardEvent) => {
		const { key, target, shiftKey } = event;
		const panel = panelRef.current;
		if (!panel) return;
		if (key === "Tab") {
			const stops = [
				...panel.querySelectorAll<HTMLElement>("input, button"),
			].filter((el) => el.tabIndex === 0);
			if (target !== (shiftKey ? stops[0] : stops.at(-1))) return;
			// From the trigger, not from the end of the page where this panel is.
			if (shiftKey) event.preventDefault();
			triggerRef.current?.focus();
			onClose();
			return;
		}
		const boxes = [
			...panel.querySelectorAll<HTMLElement>("input[type=checkbox]"),
		];
		const row = (target as Element).closest("li");
		const at = boxes.findIndex((box) => row?.contains(box));
		const inSearch = target === searchRef.current;
		let next: HTMLElement | null | undefined;
		if (key === "ArrowDown") next = boxes[at + 1];
		else if (key === "ArrowUp" && at !== -1) {
			next = at === 0 ? searchRef.current : boxes[at - 1];
		} else if (key === "Home" && !inSearch) next = boxes[0];
		else if (key === "End" && !inSearch) next = boxes.at(-1);
		else return;
		event.preventDefault();
		next?.focus();
	};

	const checkbox = (
		row: string,
		label: string,
		checked: boolean,
		onChange: () => void,
	) => (
		<input
			type="checkbox"
			aria-label={label}
			checked={checked}
			tabIndex={tabIndex(row)}
			onFocus={() => setCurrent(row)}
			onChange={onChange}
			className="size-4 shrink-0 cursor-pointer accent-primary-600 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
		/>
	);

	const section = (name: string, list: TrackerEpic[]) =>
		list.length > 0 && (
			<>
				<p id={`${id}-${name}`} className="px-2 pt-3 pb-1 text-muted text-xs">
					{name}
				</p>
				<ul aria-labelledby={`${id}-${name}`}>
					{list.map((epic) => {
						const row = String(epic.id);
						const state =
							epic.state === "done" || epic.state === "canceled"
								? EPIC_STATES.find(({ value }) => value === epic.state)?.label
								: undefined;
						return (
							<li
								key={epic.id}
								className="flex items-center gap-1 rounded-md pr-1 hover:bg-subtle"
							>
								<label className={rowClass}>
									{checkbox(
										row,
										[epic.title, epic.key, state].filter(Boolean).join(", "),
										filter.chosen.includes(epic.id),
										() => filter.toggle(epic.id),
									)}
									<EpicMark id={epic.id} />
									<span className="min-w-0 flex-1 wrap-anywhere">
										{epic.title}
									</span>
									<span className="shrink-0 text-muted text-xs tabular-nums">
										{state ? `${state}, ${epic.key}` : epic.key}
									</span>
								</label>
								<EpicDetailsButton
									epic={epic}
									tabIndex={tabIndex(row)}
									onClick={() => leaveFor(() => onOpen(epic.id))}
								/>
							</li>
						);
					})}
				</ul>
			</>
		);

	return createPortal(
		<div
			ref={panelRef}
			data-app-ui
			role="dialog"
			aria-label="Filter by epic"
			tabIndex={-1}
			style={style}
			onKeyDown={onKeyDown}
			className="flex max-h-[min(32rem,calc(100vh-1rem))] w-[min(25rem,calc(100vw-1rem))] flex-col rounded-lg border border-line bg-surface shadow-lg"
		>
			<div className="p-3 pb-2">
				<Input
					ref={searchRef}
					variant="compact"
					type="search"
					aria-label="Search epics"
					placeholder="Search epics…"
					value={query}
					onChange={(event) => setQuery(event.target.value)}
					className="w-full"
				/>
			</div>
			<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 pb-2">
				{!searching && (
					<ul aria-label="All or none">
						<li className="flex rounded-md hover:bg-subtle">
							<label className={rowClass}>
								{checkbox("all", "All epics", !filter.active, filter.clear)}
								All epics
							</label>
						</li>
						<li className="flex rounded-md hover:bg-subtle">
							<label className={rowClass}>
								{checkbox(
									"none",
									"No epic",
									filter.chosen.includes("none"),
									() => filter.toggle("none"),
								)}
								No epic
							</label>
						</li>
					</ul>
				)}
				{section("Recent", recent)}
				{section(
					searching
						? "Results"
						: recent.length > 0
							? "All others"
							: "Epics of this project",
					others,
				)}
				{found.length === 0 && (
					<div className="px-2 py-3">
						<EpicListMessage epics={epics} query={query} />
					</div>
				)}
			</div>
			<div className="flex flex-wrap items-center justify-between gap-2 border-line border-t p-2">
				<button
					type="button"
					onClick={() => leaveFor(onCreate)}
					className={`${buttonGhostClass} any-pointer-coarse:min-h-11`}
				>
					<Plus size={14} aria-hidden />
					New epic
				</button>
				<button
					type="button"
					onClick={() => leaveFor(onManage)}
					className={`${buttonGhostClass} any-pointer-coarse:min-h-11`}
				>
					Manage epics
				</button>
			</div>
		</div>,
		document.body,
	);
}
