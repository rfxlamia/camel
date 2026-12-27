import { ListFilter } from "lucide-react";
import {
	type KeyboardEvent,
	type ReactNode,
	type RefObject,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import {
	buttonGhostClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import { StatusGlyph, statusGlyphSpec } from "../../shared/TrackerGlyphs";
import { UserAvatar } from "../../shared/UserAvatar";
import { useAnchoredPopover } from "../../shared/useAnchoredPopover";
import { leaveOnTab } from "./EpicFilterPicker";
import type { TrackerVocabulary } from "./trackerTypes";
import type { PlanningFilter } from "./usePlanningFilter";
import type { PlanningPeople } from "./usePlanningPeople";

interface Props {
	filter: PlanningFilter;
	statuses: TrackerVocabulary[];
	people: PlanningPeople["people"];
}

/** Which statuses and people Planning shows (#602). */
export function PlanningFilterButton(props: Props) {
	const { filter } = props;
	const triggerRef = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	const count = filter.statuses.length + filter.assignees.length;
	return (
		<>
			<button
				ref={triggerRef}
				type="button"
				aria-label={count > 0 ? `Filter, ${count} chosen` : "Filter"}
				aria-haspopup="dialog"
				aria-expanded={open}
				onClick={() => setOpen(!open)}
				className={`${buttonSecondaryClass} min-h-9 shrink-0 any-pointer-coarse:min-h-11`}
			>
				<ListFilter size={14} aria-hidden />
				Filter
				{count > 0 && (
					<span className="min-w-5 rounded-full bg-primary-100 px-1.5 text-center text-primary-700 text-xs tabular-nums">
						{count}
					</span>
				)}
			</button>
			{open && (
				<Panel
					{...props}
					clearable={count > 0}
					triggerRef={triggerRef}
					onClose={() => setOpen(false)}
				/>
			)}
		</>
	);
}

function Panel({
	filter,
	statuses,
	people,
	clearable,
	triggerRef,
	onClose,
}: Props & {
	clearable: boolean;
	triggerRef: RefObject<HTMLButtonElement | null>;
	onClose: () => void;
}) {
	const panelRef = useRef<HTMLDivElement>(null);
	const style = useAnchoredPopover({
		open: true,
		anchorRef: triggerRef,
		popoverRef: panelRef,
		onClose: (reason) => {
			if (reason === "escape") triggerRef.current?.focus();
			onClose();
		},
		fallbackWidth: 288,
		fallbackHeight: 440,
	});
	const placed = style.visibility === "visible";
	const focusFirst = () => panelRef.current?.querySelector("input")?.focus();
	// biome-ignore lint/correctness/useExhaustiveDependencies: once, when it can take the focus.
	useEffect(() => {
		if (placed) focusFirst();
	}, [placed]);
	// Clear goes away under the focus, and a live update can take a row.
	useLayoutEffect(() => {
		if (placed && document.activeElement === document.body) focusFirst();
	});

	const row = (
		key: string | number,
		checked: boolean,
		onChange: () => void,
		label: ReactNode,
	) => (
		<label
			key={key}
			className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-2 text-content text-sm hover:bg-subtle any-pointer-coarse:min-h-11"
		>
			<input
				type="checkbox"
				checked={checked}
				onChange={onChange}
				className="size-4 shrink-0 cursor-pointer accent-primary-600 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
			/>
			{label}
		</label>
	);
	const legend = "px-2 pt-3 pb-1 text-muted text-xs";

	return createPortal(
		<div
			ref={panelRef}
			data-app-ui
			role="dialog"
			aria-label="Filter by status and assignee"
			tabIndex={-1}
			style={style}
			onKeyDown={(event: KeyboardEvent) =>
				leaveOnTab(event, panelRef.current, triggerRef.current, onClose)
			}
			className="flex max-h-[min(32rem,calc(100vh-1rem))] w-[min(18rem,calc(100vw-1rem))] flex-col rounded-lg border border-line bg-surface shadow-lg"
		>
			<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 pb-2">
				<fieldset>
					<legend className={legend}>Status</legend>
					{statuses.map((status) =>
						row(
							status.id,
							filter.statuses.includes(status.id),
							() => filter.toggleStatus(status.id),
							<>
								<StatusGlyph spec={statusGlyphSpec(statuses, status.id)} />
								<span className="min-w-0 wrap-anywhere">{status.name}</span>
							</>,
						),
					)}
				</fieldset>
				<fieldset>
					<legend className={legend}>Assignee</legend>
					{row(
						"none",
						filter.assignees.includes("none"),
						() => filter.toggleAssignee("none"),
						"Unassigned",
					)}
					{people.map(({ id, name }) =>
						row(
							id,
							filter.assignees.includes(id),
							() => filter.toggleAssignee(id),
							<>
								<UserAvatar userId={id} name={name} size={20} />
								<span className="min-w-0 wrap-anywhere">{name}</span>
							</>,
						),
					)}
				</fieldset>
			</div>
			{clearable && (
				<div className="border-line border-t p-2">
					<button
						type="button"
						onClick={filter.clearDetails}
						className={`${buttonGhostClass} any-pointer-coarse:min-h-11`}
					>
						Clear
					</button>
				</div>
			)}
		</div>,
		document.body,
	);
}
