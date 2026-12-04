import { CircleCheck } from "lucide-react";
import { useEffect, useRef } from "react";
import type { CreatedTask } from "./useMyWorkNewTask";

export interface MyWorkNewTaskSuccessProps {
	created: CreatedTask;
	workspaceName: string;
	hiddenByFilters: boolean;
	onOpen: () => void;
	onCreateAnother: () => void;
	onClose: () => void;
}

const FOCUS_RING =
	"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600";

export function MyWorkNewTaskSuccess({
	created,
	workspaceName,
	hiddenByFilters,
	onOpen,
	onCreateAnother,
	onClose,
}: MyWorkNewTaskSuccessProps) {
	const openRef = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		openRef.current?.focus();
	}, []);
	const destination = created.source === "board" ? "Board" : "Tracker";

	return (
		<div className="flex flex-col gap-4 px-4 py-4 md:px-5">
			<div role="status" className="flex items-start gap-3">
				<CircleCheck
					size={18}
					className="mt-0.5 shrink-0 text-success-700"
					aria-hidden
				/>
				<div className="min-w-0">
					<p className="font-medium text-neutral-900 text-sm">
						Created in {workspaceName}
					</p>
					<p className="mt-0.5 truncate text-neutral-600 text-sm">
						{created.key ? `${created.key} · ` : ""}
						{created.title}
					</p>
					{hiddenByFilters && (
						<p className="mt-1 text-neutral-600 text-xs">
							Hidden by current filters
						</p>
					)}
				</div>
			</div>
			<div className="flex flex-wrap items-center justify-end gap-2">
				<button
					type="button"
					onClick={onClose}
					className={`rounded-md px-3 py-1.5 text-neutral-700 text-sm transition-colors hover:bg-neutral-100 ${FOCUS_RING}`}
				>
					Close
				</button>
				<button
					type="button"
					onClick={onCreateAnother}
					className={`rounded-md border border-neutral-300 bg-neutral-100 px-3 py-1.5 font-medium text-primary-700 text-sm transition-colors hover:bg-neutral-200 ${FOCUS_RING}`}
				>
					Create another
				</button>
				<button
					type="button"
					ref={openRef}
					onClick={onOpen}
					className={`rounded-md bg-primary-600 px-3 py-1.5 font-medium text-sm text-white shadow-[0_1px_2px_rgba(0,0,0,0.1)] transition-colors hover:bg-primary-700 ${FOCUS_RING}`}
				>
					Open in {destination}
				</button>
			</div>
		</div>
	);
}
