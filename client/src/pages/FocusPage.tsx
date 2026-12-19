import { ArrowLeftRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { api } from "../api";
import { useBoard } from "../features/board";
import {
	BackBar,
	errorScreen,
	exitButtonClass,
	FocusRadio,
	FocusTaskPicker,
	FocusTimer,
	focusLoadingScreen,
	pickerScreen,
	useChooseAnotherTask,
	useFocusSession,
} from "../features/focus";
import { useWorkspace } from "../shared/WorkspaceContext";
import type { FocusSession } from "../types";

const TASK_LOAD_ERROR =
	"Couldn't load this task. Check your connection and try again.";

type TaskContent = {
	title: string;
	description: string;
};

export default function FocusPage() {
	const navigate = useNavigate();
	const { activeWorkspaceId, focusSessionHydrated, focusModeEnabled } =
		useWorkspace();
	const { subscribeCardEvents, subscribeTrackerEvents } = useBoard();
	const { session, loading, actionError, start, pause, resume, finish } =
		useFocusSession();

	const finishingRef = useRef(false);
	// A pick from the no-session picker that is still in flight or asking
	// "Switch focus?". It keeps that picker up while a session another tab
	// started is adopted, so the prompt for the picked task is not lost.
	const [holdPicker, setHoldPicker] = useState(false);
	const [pending, setPending] = useState(false);
	const [task, setTask] = useState<TaskContent | null>(null);
	const [taskLoading, setTaskLoading] = useState(false);
	const [taskError, setTaskError] = useState<string | null>(null);
	const taskLoadGeneration = useRef(0);
	const {
		choosing,
		open: openPicker,
		close: closePicker,
		chooseButtonRef,
	} = useChooseAnotherTask(session);

	// A switch lands as a different session: drop the old task's text.
	// biome-ignore lint/correctness/useExhaustiveDependencies: id and task are the session's identity.
	useEffect(() => {
		setTask(null);
	}, [session?.id, session?.taskId]);

	// This surface hides the app chrome, so it needs its own way out. Leaving
	// does not finish the session — it stays live and the sidebar Focus item
	// brings the user back.
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || event.defaultPrevented) return;
			// An open modal owns Escape — the workspace picker and blocking
			// invite render on this surface too, and dismissing one must not
			// also route the user off the page.
			if (document.querySelector('[role="dialog"]')) return;
			if (choosing) {
				closePicker();
				return;
			}
			navigate("/board");
		};
		window.addEventListener("keydown", onKeyDown);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
		};
	}, [navigate, choosing, closePicker]);

	const loadTask = useCallback(
		async (sess: FocusSession) => {
			if (activeWorkspaceId === null) return;
			const generation = ++taskLoadGeneration.current;
			setTaskLoading(true);
			setTaskError(null);
			try {
				if (sess.source === "board") {
					const card = await api.getCard(activeWorkspaceId, sess.taskId);
					if (generation !== taskLoadGeneration.current) return;
					setTask({ title: card.title, description: card.description });
				} else if (!sess.taskKey) {
					if (generation !== taskLoadGeneration.current) return;
					setTask(null);
					setTaskError(TASK_LOAD_ERROR);
				} else {
					const item = await api.getWorkItem(activeWorkspaceId, sess.taskKey);
					if (generation !== taskLoadGeneration.current) return;
					setTask({ title: item.title, description: item.description });
				}
			} catch {
				if (generation !== taskLoadGeneration.current) return;
				setTask(null);
				setTaskError(TASK_LOAD_ERROR);
			} finally {
				if (generation === taskLoadGeneration.current) {
					setTaskLoading(false);
				}
			}
		},
		[activeWorkspaceId],
	);

	useEffect(() => {
		if (!session || activeWorkspaceId === null) return;
		void loadTask(session);
	}, [session, activeWorkspaceId, loadTask]);

	useEffect(() => {
		if (!session || session.source !== "board" || activeWorkspaceId === null) {
			return;
		}
		const taskId = session.taskId;
		return subscribeCardEvents((event) => {
			if (event.type === "card.updated" && event.cardId === taskId) {
				void loadTask(session);
			}
		});
	}, [session, activeWorkspaceId, subscribeCardEvents, loadTask]);

	useEffect(() => {
		if (
			!session ||
			session.source !== "tracker" ||
			activeWorkspaceId === null
		) {
			return;
		}
		const taskId = session.taskId;
		return subscribeTrackerEvents((event) => {
			if (
				event.type === "tracker.updated" &&
				event.trackerItemId !== undefined &&
				event.trackerItemId === taskId
			) {
				void loadTask(session);
			}
		});
	}, [session, activeWorkspaceId, subscribeTrackerEvents, loadTask]);

	const runAction = useCallback(async (action: () => Promise<void>) => {
		setPending(true);
		try {
			await action();
		} finally {
			setPending(false);
		}
	}, []);

	const handleFinish = useCallback(async () => {
		finishingRef.current = true;
		try {
			const finished = await finish();
			const path = finished.returnPath || "/board";
			navigate(path);
		} catch {
			finishingRef.current = false;
		}
	}, [finish, navigate]);

	// The app chrome that used to signal "still loading" is gone on this
	// surface, so an empty return would read as a broken white window.
	if (actionError && !focusSessionHydrated) {
		return errorScreen(actionError, () => navigate("/board"));
	}

	if (loading || !focusSessionHydrated) {
		return focusLoadingScreen;
	}

	// Finish clears the session before it navigates away; keep the loading
	// screen up so the picker does not flash (and fetch) on the way out.
	if (session === null && finishingRef.current) return focusLoadingScreen;

	if (session === null || (holdPicker && !choosing)) {
		return pickerScreen(
			<BackBar label="Back to board" onBack={() => navigate("/board")} />,
			focusModeEnabled ? (
				<FocusTaskPicker onHoldChange={setHoldPicker} />
			) : (
				<p className="text-sm text-neutral-600">Focus mode is off.</p>
			),
		);
	}

	if (choosing) {
		return pickerScreen(
			<BackBar label="Back to focus" onBack={closePicker} />,
			<FocusTaskPicker onPicked={closePicker} autoFocusSearch />,
		);
	}

	if (taskLoading && task === null && taskError === null) {
		return focusLoadingScreen;
	}

	if (taskError) {
		return errorScreen(taskError, () => navigate("/board"));
	}

	return (
		<div className="relative isolate flex min-h-full flex-col bg-primary-100">
			<div
				aria-hidden="true"
				className="focus-valley pointer-events-none absolute inset-x-0 top-0 -z-10 h-dvh max-md:opacity-60"
			/>
			<BackBar label="Back to board" onBack={() => navigate("/board")} />

			<div className="flex flex-1 flex-col items-center justify-center px-4 pb-10 pt-3">
				<h1 className="max-w-[32ch] [overflow-wrap:anywhere] text-balance text-center font-sans text-lg font-semibold leading-[1.3] tracking-[-0.01em] text-neutral-900 md:text-xl">
					{task?.title}
				</h1>
				{focusModeEnabled ? (
					<button
						ref={chooseButtonRef}
						type="button"
						onClick={openPicker}
						className={exitButtonClass}
					>
						<ArrowLeftRight size={15} aria-hidden /> Choose another task
					</button>
				) : null}

				{actionError ? (
					<p className="mt-5 max-w-[46ch] rounded-md border border-error-500 bg-error-100 px-4 py-3 text-center text-sm text-error-900">
						{actionError}
					</p>
				) : null}

				<div className="mt-5 w-full">
					<FocusTimer
						session={session}
						pending={pending}
						onStart={() => runAction(start)}
						onPause={() => runAction(pause)}
						onResume={() => runAction(resume)}
						onFinish={handleFinish}
					/>
				</div>

				<FocusRadio />
				{task?.description ? (
					<div className="mt-8 [overflow-wrap:anywhere] w-full max-w-[58ch] rounded-lg bg-white p-5 shadow-sm">
						<p className="whitespace-pre-wrap font-sans text-sm leading-[1.65] text-neutral-600">
							{task.description}
						</p>
					</div>
				) : null}
			</div>
		</div>
	);
}
