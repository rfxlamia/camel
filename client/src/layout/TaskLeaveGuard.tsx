import {
	type RefObject,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { useBlocker } from "react-router";
import { EpicLeaveDialog } from "../features/tracker";
import { openTaskKey } from "../shared/taskLink";

const REASON = "Your changes to this task aren't saved.";

/**
 * Asks before an unsaved draft goes, also with the tab (#629). Render it only
 * while there is one: the router asks the newest blocker, and an Epic drawer
 * below may have its own.
 */
export function TaskLeaveGuard({
	bypassRef,
	proceedRef,
	onStay,
}: {
	/** True once the task is gone: nothing is left to save. */
	bypassRef: RefObject<boolean>;
	/** Lets the navigation that waits for the answer go. */
	proceedRef: RefObject<(() => void) | null>;
	/** Must be stable. Also called when the draft was saved meanwhile. */
	onStay: () => void;
}) {
	const blocker = useBlocker(
		({ currentLocation: from, nextLocation: to }) =>
			!bypassRef.current &&
			// The same task stays open when only the page below it changes.
			openTaskKey(from.search) !== openTaskKey(to.search),
	);
	const { proceed } = blocker;
	useEffect(() => {
		proceedRef.current = proceed ?? null;
		return () => {
			proceedRef.current = null;
		};
	}, [proceed, proceedRef]);
	useEffect(() => onStay, [onStay]);
	useEffect(() => {
		const warn = (event: BeforeUnloadEvent) => event.preventDefault();
		window.addEventListener("beforeunload", warn);
		return () => window.removeEventListener("beforeunload", warn);
	}, []);

	if (blocker.state !== "blocked") return null;
	return (
		<EpicLeaveDialog
			reason={REASON}
			onStay={() => {
				blocker.reset();
				onStay();
			}}
			onDiscard={blocker.proceed}
		/>
	);
}

/** The ways out that nobody chose: they go without asking. */
export function useTaskLeave(
	onClose: () => void,
	onRenamed: (key: string) => void,
) {
	const bypassRef = useRef(false);
	const proceedRef = useRef<(() => void) | null>(null);
	/** Stable, like both arguments. */
	const onGone = useCallback(() => {
		bypassRef.current = true;
		// A question that is open has its answer.
		if (proceedRef.current) proceedRef.current();
		else onClose();
	}, [onClose]);
	const followRename = useCallback(
		(key: string) => {
			bypassRef.current = true;
			onRenamed(key);
		},
		[onRenamed],
	);
	return { guard: { bypassRef, proceedRef }, onGone, followRename };
}

/**
 * Asks before something starts that leaves the task (#600). The draft and its
 * guard stay until `onLeave`, as what started may still be refused.
 */
export function useAskFirst(draft: boolean, bypassRef: RefObject<boolean>) {
	const [waiting, setWaiting] = useState<{ start: () => void } | null>(null);
	const discardRef = useRef(false);
	return {
		ask: (start: () => void) => {
			discardRef.current = false;
			if (draft) setWaiting({ start });
			else start();
		},
		onLeave: () => {
			if (discardRef.current) bypassRef.current = true;
		},
		question: waiting && (
			<EpicLeaveDialog
				reason={REASON}
				onStay={() => setWaiting(null)}
				onDiscard={() => {
					setWaiting(null);
					discardRef.current = true;
					waiting.start();
				}}
			/>
		),
	};
}
