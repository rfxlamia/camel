import { type RefObject, useRef, useState } from "react";
import { ModalDialog } from "../../shared/ModalDialog";
import { rollup } from "../../shared/trackerRollup";
import { Input } from "../../shared/ui";
import { progressText } from "./EpicDrawerTasks";
import {
	EpicDetailsButton,
	EpicListMessage,
	EpicMark,
	moveEpicFocus,
	searchEpics,
} from "./EpicList";
import { EPIC_STATES } from "./epicState";
import type { WorkItem } from "./trackerTypes";
import type { ProjectEpics } from "./useProjectEpics";

/** Every Epic of the project, to find one and open it (#602). */
export function EpicManager({
	epics,
	itemsByEpic,
	focusId,
	onOpen,
	onClose,
	returnFocusRef,
}: {
	epics: Pick<ProjectEpics, "epics" | "loaded" | "failed" | "reload">;
	itemsByEpic: ReadonlyMap<number, WorkItem[]>;
	/** The Epic the person came back from. */
	focusId?: number;
	onOpen: (epicId: number) => void;
	onClose: () => void;
	returnFocusRef: RefObject<HTMLElement | null>;
}) {
	const [query, setQuery] = useState("");
	const searchRef = useRef<HTMLInputElement>(null);
	const rowRef = useRef<HTMLButtonElement>(null);
	const found = searchEpics(epics.epics, query);
	const cameBack = found.some((epic) => epic.id === focusId);
	const [initialFocusRef] = useState(cameBack ? rowRef : searchRef);
	return (
		<ModalDialog
			title="Manage epics"
			busy={false}
			placement="right"
			onClose={onClose}
			initialFocusRef={initialFocusRef}
			returnFocusRef={returnFocusRef}
		>
			<div
				className="contents"
				onKeyDown={(event) =>
					moveEpicFocus(
						event,
						searchRef.current,
						event.currentTarget.querySelectorAll<HTMLElement>(
							"li > button:first-child",
						),
					)
				}
			>
				<Input
					ref={searchRef}
					type="search"
					aria-label="Search epics"
					placeholder="Search epics…"
					value={query}
					onChange={(event) => setQuery(event.target.value)}
					className="mt-4 w-full shrink-0"
				/>
				{found.length === 0 ? (
					<div className="mt-4">
						<EpicListMessage epics={epics} query={query} />
					</div>
				) : (
					<ul aria-label="Epics" className="-mx-2 mt-3 flex flex-col">
						{found.map((epic) => (
							<li
								key={epic.id}
								className="flex items-center gap-1 rounded-md pr-1 hover:bg-subtle"
							>
								<button
									ref={epic.id === focusId ? rowRef : undefined}
									type="button"
									onClick={() => onOpen(epic.id)}
									className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 rounded-md px-2 py-2.5 text-left text-sm focus-visible:outline-2 focus-visible:outline-focus"
								>
									<span className="flex h-5 items-center">
										<EpicMark id={epic.id} />
									</span>
									<span className="flex min-w-0 flex-1 flex-col gap-0.5">
										<span className="font-semibold text-content wrap-anywhere">
											{epic.title}
										</span>
										<span className="flex flex-wrap gap-x-3 text-muted text-xs tabular-nums">
											<span>{epic.key}</span>
											<span>
												{
													EPIC_STATES.find(({ value }) => value === epic.state)
														?.label
												}
											</span>
											<span>
												{progressText(rollup(itemsByEpic.get(epic.id) ?? []))}
											</span>
										</span>
									</span>
								</button>
								<EpicDetailsButton
									epic={epic}
									onClick={() => onOpen(epic.id)}
								/>
							</li>
						))}
					</ul>
				)}
			</div>
		</ModalDialog>
	);
}
