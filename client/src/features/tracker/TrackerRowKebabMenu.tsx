import type { RefObject } from "react";
import { createPortal } from "react-dom";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import type {
	TrackerItem,
	TrackerProject,
	TrackerVocabulary,
	WorkspaceMember,
} from "../../types";
import { ConvertButton } from "./convertContext";
import { TrackerRowKebabMenuFields } from "./TrackerRowKebabMenuFields";
import type { TrackerAuxiliaryLoadState } from "./trackerAuxiliaryState";
import { useTrackerRowKebabMenuChrome } from "./trackerRowKebabMenuChrome";
import { TrashButton } from "./trashContext";

export interface TrackerRowKebabMenuProps {
	columnPicker?:
		| false
		| ((
				open: boolean,
				onOpenChange: (open: boolean) => void,
		  ) => React.ReactNode);
	anchorRef: RefObject<HTMLElement | null>;
	idPrefix: string;
	item: TrackerItem;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	projects?: TrackerProject[];
	priorities: TrackerVocabulary[];
	labels?: TrackerVocabulary[];
	members?: WorkspaceMember[];
	labelsLoadState?: TrackerAuxiliaryLoadState;
	membersLoadState?: TrackerAuxiliaryLoadState;
	onDateChange?: (dates: {
		startDate: string | null;
		endDate: string | null;
	}) => void;
	onProjectChange?: (projectId: number) => void;
	onPhaseChange?: (phaseId: number) => void;
	onPriorityChange?: (priorityId: number | null) => void;
	onAssigneeToggle?: (toggledId: number) => void;
	onLabelToggle?: (toggledId: number) => void;
}

export function TrackerRowKebabMenu({
	columnPicker,
	anchorRef,
	idPrefix,
	item,
	open,
	onOpenChange,
	projects,
	priorities,
	labels,
	members,
	labelsLoadState,
	membersLoadState,
	onDateChange,
	onProjectChange,
	onPhaseChange,
	onPriorityChange,
	onAssigneeToggle,
	onLabelToggle,
}: TrackerRowKebabMenuProps) {
	const {
		panelRef,
		panelCoords,
		activeField,
		requestField,
		closePanel,
		datePopoverRef,
	} = useTrackerRowKebabMenuChrome({
		anchorRef,
		idPrefix,
		open,
		onOpenChange,
	});

	if (!open) return null;

	return createPortal(
		<div
			ref={panelRef}
			data-app-ui
			role="dialog"
			aria-label={`More properties for ${item.key}`}
			aria-modal="true"
			tabIndex={-1}
			onKeyDown={(event) => {
				if (event.key !== "Tab") return;
				const focusableElements = Array.from(
					event.currentTarget.querySelectorAll<HTMLElement>(
						'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
					),
				);
				if (focusableElements.length === 0) return;
				const first = focusableElements[0]!;
				const last = focusableElements.at(-1)!;
				if (event.shiftKey && document.activeElement === first) {
					event.preventDefault();
					last.focus();
				} else if (!event.shiftKey && document.activeElement === last) {
					event.preventDefault();
					first.focus();
				}
			}}
			style={{
				position: "fixed",
				top: panelCoords?.top ?? 0,
				left: panelCoords?.left ?? 0,
				...(panelCoords ? { maxHeight: panelCoords.maxHeight } : {}),
				zIndex: 50,
			}}
			className="w-72 max-w-[calc(100vw-16px)] overflow-y-auto overscroll-contain rounded-lg border border-neutral-200 bg-white p-3 shadow-[0_8px_24px_rgba(23,42,62,0.12)]"
		>
			<div className="mb-3 flex items-center justify-between gap-2">
				<h2 className="font-medium text-neutral-900 text-sm">Properties</h2>
				<button
					type="button"
					aria-label="Close properties panel"
					onClick={closePanel}
					className="inline-flex min-h-8 items-center rounded-full px-3 text-neutral-600 text-sm any-pointer-coarse:min-h-11 any-pointer-coarse:min-w-11 hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
				>
					Close
				</button>
			</div>

			{columnPicker &&
				columnPicker(activeField === "column", (next) =>
					requestField(next ? "column" : null),
				)}
			<TrackerRowKebabMenuFields
				idPrefix={idPrefix}
				item={item}
				activeField={activeField}
				requestField={requestField}
				datePopoverRef={datePopoverRef}
				projects={projects}
				priorities={priorities}
				labels={labels}
				members={members}
				labelsLoadState={labelsLoadState}
				membersLoadState={membersLoadState}
				{...(onDateChange ? { onDateChange } : {})}
				{...(onProjectChange ? { onProjectChange } : {})}
				{...(onPhaseChange ? { onPhaseChange } : {})}
				{...(onPriorityChange ? { onPriorityChange } : {})}
				{...(onAssigneeToggle ? { onAssigneeToggle } : {})}
				{...(onLabelToggle ? { onLabelToggle } : {})}
			/>
			<ConvertButton
				type="task"
				item={item}
				onStart={() => onOpenChange(false)}
				className={`${buttonSecondaryClass} mt-3 w-full`}
			/>
			<TrashButton
				type="task"
				item={item}
				onStart={() => onOpenChange(false)}
				className={`${buttonSecondaryClass} mt-2 w-full`}
			/>
		</div>,
		document.body,
	);
}
