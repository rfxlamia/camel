import { type ReactNode, useCallback, useState } from "react";
import { ApiError } from "../../api";
import { refusalMessage } from "../../shared/apiRequest";
import { useShowToast } from "../../shared/ToastContext";
import type { WorkItemSource } from "../../types";
import { useFocusSession } from "./FocusSessionContext";
import { FocusSwitchDialog } from "./FocusSwitchDialog";

type Target = { source: WorkItemSource; taskId: number };

/**
 * Focus a task, or ask "Switch focus?" when another task is live. Shared by
 * "Focus on this task" and the focus picker so both behave the same way.
 */
export function useFocusTaskChoice({ onOpened }: { onOpened: () => void }): {
	choose: (source: WorkItemSource, taskId: number) => Promise<void>;
	pending: boolean;
	dialog: ReactNode;
} {
	const showToast = useShowToast();
	const { session, focus, switchTo } = useFocusSession();
	const [pending, setPending] = useState(false);
	const [switchTarget, setSwitchTarget] = useState<Target | null>(null);

	const confirmSwitch = useCallback(async () => {
		if (switchTarget === null) return;
		setPending(true);
		try {
			if (session === null) {
				// The live session ended while the dialog was open (another tab).
				await focus(switchTarget);
			} else {
				await switchTo({
					...switchTarget,
					version: session.version,
					sessionId: session.id,
				});
			}
			setSwitchTarget(null);
			onOpened();
		} catch (err) {
			showToast(
				refusalMessage(err) ?? "Couldn't switch focus. Try again.",
				"error",
			);
		} finally {
			setPending(false);
		}
	}, [focus, onOpened, session, showToast, switchTarget, switchTo]);

	const choose = useCallback(
		async (source: WorkItemSource, taskId: number) => {
			if (pending) return;
			if (
				session !== null &&
				session.source === source &&
				session.taskId === taskId
			) {
				onOpened();
				return;
			}
			setPending(true);
			try {
				await focus({ source, taskId });
				onOpened();
			} catch (err) {
				if (
					err instanceof ApiError &&
					err.status === 409 &&
					err.code === "session_active" &&
					err.session
				) {
					setSwitchTarget({ source, taskId });
					return;
				}
				showToast(
					refusalMessage(err) ?? "Couldn't start focus. Try again.",
					"error",
				);
			} finally {
				setPending(false);
			}
		},
		[focus, onOpened, pending, session, showToast],
	);

	const dialog =
		switchTarget === null ? null : (
			<FocusSwitchDialog
				pending={pending}
				onCancel={() => {
					if (!pending) setSwitchTarget(null);
				}}
				onConfirm={confirmSwitch}
			/>
		);

	return { choose, pending, dialog };
}
