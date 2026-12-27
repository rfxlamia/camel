import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { ModalDialog } from "../shared/ModalDialog";
import { ToastHost } from "../shared/Toast";
import {
	isOverPage,
	searchWithTask,
	useCloseRequests,
} from "../shared/taskLink";
import TaskDetail from "./TaskDetail";

/** One task beside the page the member is on (#600). */
export default function TaskDrawer({ taskKey }: { taskKey: string }) {
	const location = useLocation();
	const navigate = useNavigate();
	const locationRef = useRef(location);
	locationRef.current = location;
	/** A close is on its way; a second one would leave the page underneath. */
	const closingRef = useRef(false);
	/** What waits for the drawer to be gone. */
	const thenRef = useRef<(() => void) | null>(null);
	const [actions, setActions] = useState<HTMLElement | null>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: once per navigation.
	useEffect(() => {
		closingRef.current = false;
		thenRef.current = null;
	}, [location]);

	// Runs before the cleanup of the parts inside, so `stay` can't clear it.
	useEffect(
		() => () => {
			const then = thenRef.current;
			thenRef.current = null;
			then?.();
		},
		[],
	);

	const stay = useCallback(() => {
		closingRef.current = false;
		thenRef.current = null;
	}, []);

	const close = useCallback(() => {
		if (closingRef.current) return;
		closingRef.current = true;
		const { pathname, search, state } = locationRef.current;
		if (isOverPage(state)) void navigate(-1);
		else
			void navigate(
				{ pathname, search: searchWithTask(search, null) },
				{ replace: true, state },
			);
	}, [navigate]);

	const closeThen = useCallback(
		(then: () => void) => {
			thenRef.current = then;
			close();
		},
		[close],
	);
	useCloseRequests(closeThen);

	const rename = useCallback(
		(key: string) => {
			const { pathname, search, hash, state } = locationRef.current;
			void navigate(
				{ pathname, search: searchWithTask(search, key), hash },
				{ replace: true, state },
			);
		},
		[navigate],
	);

	return (
		<ModalDialog
			title={taskKey}
			busy={false}
			placement="right"
			wide
			onClose={close}
			actions={
				<div
					data-task-actions
					ref={setActions}
					className="flex items-center gap-1.5"
				/>
			}
		>
			<TaskDetail
				key={taskKey}
				taskKey={taskKey}
				actionsSlot={actions}
				onClose={close}
				onStay={stay}
				onRenamed={rename}
			/>
			<ToastHost />
		</ModalDialog>
	);
}
