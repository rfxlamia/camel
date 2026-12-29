// What the Epic picker and Manage epics share.
import { EllipsisVertical, Layers } from "lucide-react";
import type { KeyboardEvent } from "react";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { getTrackerPalette } from "../../shared/trackerPalette";
import type { TrackerEpic } from "./trackerTypes";
import type { ProjectEpics } from "./useProjectEpics";

/** The mark of an Epic in Planning, always beside its title. */
export const EpicMark = ({ id }: { id: number }) => (
	<Layers
		size={16}
		aria-hidden
		className={`shrink-0 ${getTrackerPalette(id).ink}`}
	/>
);

const isClosed = ({ state }: TrackerEpic) =>
	state === "done" || state === "canceled";

/** The Epics whose title or key has the text, closed ones last. */
export function findEpics(epics: TrackerEpic[], query: string) {
	const text = query.trim().toLowerCase();
	const found = epics.filter(({ key, title }) =>
		[key, title].some((value) => value.toLowerCase().includes(text)),
	);
	return [
		...found.filter((epic) => !isClosed(epic)),
		...found.filter(isClosed),
	];
}

/** The Epics whose title or key has the text, in the project's saved order. */
export function searchEpics(epics: TrackerEpic[], query: string) {
	const text = query.trim().toLowerCase();
	return epics.filter(({ key, title }) =>
		[key, title].some((value) => value.toLowerCase().includes(text)),
	);
}

/** Arrow keys, Home and End between the search and each row's own control. */
export function moveEpicFocus(
	event: KeyboardEvent,
	search: HTMLElement | null,
	controls: Iterable<HTMLElement>,
) {
	const { key, target } = event;
	const rows = [...controls];
	const row = (target as Element).closest("li");
	const at = rows.findIndex((control) => row?.contains(control));
	let next: HTMLElement | null | undefined;
	if (key === "ArrowDown") next = rows[at + 1];
	else if (key === "ArrowUp" && at !== -1) {
		next = at === 0 ? search : rows[at - 1];
	} else if (key === "Home" && target !== search) next = rows[0];
	else if (key === "End" && target !== search) next = rows.at(-1);
	else return;
	event.preventDefault();
	next?.focus();
}

export function EpicDetailsButton({
	epic,
	tabIndex,
	onClick,
}: {
	epic: TrackerEpic;
	tabIndex?: number;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			aria-label={`Open details of ${epic.key}`}
			tabIndex={tabIndex}
			onClick={onClick}
			className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-contrast hover:text-content focus-visible:outline-2 focus-visible:outline-focus any-pointer-coarse:size-11"
		>
			<EllipsisVertical size={16} aria-hidden />
		</button>
	);
}

/** Why a list shows no Epics. */
export function EpicListMessage({
	epics: { epics, loaded, failed, reload },
	query,
}: {
	epics: Pick<ProjectEpics, "epics" | "loaded" | "failed" | "reload">;
	query: string;
}) {
	if (failed && !loaded) {
		return (
			<div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
				<p className="text-error-700">Couldn't load this project's epics.</p>
				<button
					type="button"
					onClick={() => void reload()}
					className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
				>
					Try again
				</button>
			</div>
		);
	}
	return (
		<p role="status" className="text-muted text-sm wrap-anywhere">
			{!loaded
				? "Loading…"
				: epics.length === 0
					? "No epics yet. An epic gathers the tasks behind one outcome."
					: `No epics match “${query.trim()}”.`}
		</p>
	);
}
