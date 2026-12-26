import { ChevronDown, X } from "lucide-react";
import { useState } from "react";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { EpicFilterPicker, type EpicFilterProps } from "./EpicFilterPicker";
import type { TrackerEpic } from "./trackerTypes";
import type { PlanningFilter } from "./usePlanningFilter";

function chosenText({ chosen }: PlanningFilter, epics: TrackerEpic[]) {
	if (chosen.length === 0) return "All epics";
	if (chosen.length > 1) return `${chosen.length} epics`;
	if (chosen[0] === "none") return "No epic";
	return epics.find(({ id }) => id === chosen[0])?.title ?? "1 epic";
}

/** Which Epics Planning shows, and the way to each Epic's details (#602). */
export function EpicFilter(props: EpicFilterProps) {
	const { epics, filter, triggerRef } = props;
	const [open, setOpen] = useState(false);
	const text = chosenText(filter, epics.epics);
	return (
		<div className="flex min-w-0 items-center gap-1">
			<button
				ref={triggerRef}
				type="button"
				aria-label={`Filter by epic: ${text}`}
				aria-haspopup="dialog"
				aria-expanded={open}
				onClick={() => setOpen(!open)}
				className={`${buttonSecondaryClass} min-h-9 min-w-0 any-pointer-coarse:min-h-11`}
			>
				<span className="max-w-56 truncate">{text}</span>
				<ChevronDown size={14} aria-hidden className="shrink-0" />
			</button>
			{filter.chosen.length > 0 && (
				<button
					type="button"
					aria-label="Clear epic filter"
					onClick={() => {
						filter.clear();
						triggerRef.current?.focus();
					}}
					className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-subtle hover:text-content focus-visible:outline-2 focus-visible:outline-focus any-pointer-coarse:size-11"
				>
					<X size={16} aria-hidden />
				</button>
			)}
			{open && <EpicFilterPicker {...props} onClose={() => setOpen(false)} />}
		</div>
	);
}
