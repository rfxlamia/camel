// #556: conversions between Epic, Task and Subtask start on the project page,
// which provides this. Elsewhere the button shows nothing.
import { Repeat } from "lucide-react";
import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useMemo,
	useRef,
	useState,
} from "react";
import { refusalMessage } from "../../shared/apiRequest";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { useShowToast } from "../../shared/ToastContext";
import {
	type ConvertRequest,
	convertWorkItem,
} from "../../shared/workItemConvert";
import { ConvertDialog } from "./ConvertDialog";
import type { WorkItem } from "./trackerTypes";
import { TrashProvider } from "./trashContext";

export type ConvertTarget = {
	type: "task" | "subtask" | "epic";
	item: Pick<WorkItem, "id" | "key" | "title" | "version">;
};

const ConvertContext = createContext<((target: ConvertTarget) => void) | null>(
	null,
);

/** Starts a conversion; null outside the project page. */
export const useStartConvert = () => useContext(ConvertContext);

export function ConvertProvider({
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
	const [choosing, setChoosing] = useState<ConvertTarget | null>(null);
	const sending = useRef(false);

	const send = useCallback(
		async (key: string, request: ConvertRequest) => {
			if (sending.current) {
				showToast(
					"Another conversion is still being saved. Try again.",
					"info",
				);
				return;
			}
			sending.current = true;
			try {
				await convertWorkItem(workspaceId, key, request);
				showToast(`${key} was converted.`, "success");
				onDone();
			} catch (err) {
				const said = refusalMessage(err);
				showToast(
					said ??
						(err instanceof Error ? err.message : "Couldn't convert this."),
					"error",
				);
				// What the page shows may be behind.
				if (!said) onDone();
			} finally {
				sending.current = false;
			}
		},
		[workspaceId, showToast, onDone],
	);

	const tasksOf = (epicId: number) =>
		tasks.filter((task) => task.epicId === epicId);

	// There is nothing to choose for a Subtask, or for an Epic without Tasks.
	const start = useMemo(
		() => (target: ConvertTarget) => {
			const { type, item } = target;
			if (
				type === "subtask" ||
				(type === "epic" && !tasks.some((task) => task.epicId === item.id))
			) {
				void send(item.key, { version: item.version, to: "task" });
			} else setChoosing(target);
		},
		[tasks, send],
	);

	return (
		<ConvertContext.Provider value={start}>
			{/* Deleting is offered wherever converting is (#557). */}
			<TrashProvider workspaceId={workspaceId} tasks={tasks} onDone={onDone}>
				{children}
			</TrashProvider>
			{choosing && (
				<ConvertDialog
					target={choosing}
					parents={tasks.filter((task) => task.id !== choosing.item.id)}
					tasks={tasksOf(choosing.item.id)}
					onClose={() => setChoosing(null)}
					onSubmit={(request) => {
						setChoosing(null);
						void send(choosing.item.key, request);
					}}
				/>
			)}
		</ConvertContext.Provider>
	);
}

export function ConvertButton({
	onStart,
	compact,
	className = buttonSecondaryClass,
	...target
}: ConvertTarget & {
	/** Closes what the button sits in. */
	onStart?: () => void;
	/** Shows only the icon on a narrow screen. */
	compact?: boolean;
	className?: string;
}) {
	const start = useContext(ConvertContext);
	if (!start) return null;
	return (
		<button
			type="button"
			aria-label={`Convert ${target.item.key}`}
			onClick={() => {
				onStart?.();
				start(target);
			}}
			className={`${className} any-pointer-coarse:min-h-11`}
		>
			<Repeat size={13} aria-hidden />
			<span className={compact ? "max-sm:sr-only" : undefined}>Convert</span>
		</button>
	);
}
