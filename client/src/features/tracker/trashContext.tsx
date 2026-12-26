// #557: deleting work from the project page, which provides this. Elsewhere
// the button shows nothing.
import { Trash2 } from "lucide-react";
import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useRef,
} from "react";
import { refusalMessage } from "../../shared/apiRequest";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { useShowToast } from "../../shared/ToastContext";
import { askWorkItemPrompt } from "../../shared/workItemPrompts";
import { trashWorkItem } from "../../shared/workItemTrash";
import type { WorkItem } from "./trackerTypes";

export type TrashTarget = {
	type: "task" | "subtask" | "epic";
	item: Pick<WorkItem, "id" | "key" | "title" | "version">;
};

const TrashContext = createContext<((target: TrashTarget) => void) | null>(
	null,
);

/** Starts a deletion; null outside the project page. */
export const useStartTrash = () => useContext(TrashContext);

export function TrashProvider({
	workspaceId,
	tasks,
	onDone,
	children,
}: {
	workspaceId: number;
	/** The Tasks of the project, unfiltered. */
	tasks: WorkItem[];
	/** Reloads what the page shows. */
	onDone: () => void;
	children: ReactNode;
}) {
	const showToast = useShowToast();
	const sending = useRef(false);

	const start = useCallback(
		async ({ type, item }: TrashTarget) => {
			if (sending.current) return;
			sending.current = true;
			try {
				const { key, title, version } = item;
				// The server has nothing to ask about an Epic without Tasks.
				if (type === "epic" && !tasks.some((t) => t.epicId === item.id)) {
					const yes = await askWorkItemPrompt({
						kind: "delete",
						deletion: {
							token: "",
							item: { key, title, type },
							groups: [],
						},
						changed: false,
					});
					if (!yes) return;
				}
				await trashWorkItem(workspaceId, key, version);
				showToast(`${key} moved to Trash.`, "success");
				onDone();
			} catch (err) {
				const said = refusalMessage(err);
				showToast(
					said ??
						(err instanceof Error ? err.message : "Couldn't delete this."),
					"error",
				);
				// What the page shows may be behind.
				if (!said) onDone();
			} finally {
				sending.current = false;
			}
		},
		[workspaceId, tasks, showToast, onDone],
	);

	return (
		<TrashContext.Provider value={start}>{children}</TrashContext.Provider>
	);
}

export function TrashButton({
	onStart,
	compact,
	className = buttonSecondaryClass,
	...target
}: TrashTarget & {
	/** Closes what the button sits in. */
	onStart?: () => void;
	/** Shows only the icon on a narrow screen. */
	compact?: boolean;
	className?: string;
}) {
	const start = useContext(TrashContext);
	if (!start) return null;
	return (
		<button
			type="button"
			aria-label={`Delete ${target.item.key}`}
			onClick={() => {
				onStart?.();
				start(target);
			}}
			className={`${className} text-error-900! any-pointer-coarse:min-h-11`}
		>
			<Trash2 size={13} aria-hidden />
			<span className={compact ? "max-sm:sr-only" : undefined}>Delete</span>
		</button>
	);
}
