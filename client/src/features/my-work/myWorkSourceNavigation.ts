import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import type { MyWorkItem } from "../../shared/myWorkTypes";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { workItemSourcePath } from "../../shared/workItemPath";
import {
	getSwitchAttemptState,
	type SwitchAttemptInput,
	type SwitchAttemptState,
} from "../../shared/workspaceSwitcher";

/** The identity fields source navigation needs; a full MyWorkItem satisfies it. */
export type MyWorkNavigationTarget = Pick<
	MyWorkItem,
	"id" | "key" | "columnId" | "workspaceId" | "parent"
>;

export interface MyWorkSourceNavigation {
	to: string;
	workspaceId: number;
	guardState: SwitchAttemptState;
}

/** Plan an explicit source transition using the existing workspace guard state. */
export function planMyWorkSourceNavigation(
	item: MyWorkNavigationTarget,
	context: SwitchAttemptInput,
): MyWorkSourceNavigation {
	return {
		to: getMyWorkSourcePath(item),
		workspaceId: item.workspaceId,
		guardState: getSwitchAttemptState(context),
	};
}

export function getMyWorkSourcePath(
	item: Omit<MyWorkNavigationTarget, "workspaceId">,
): string {
	return workItemSourcePath(item);
}

interface PendingSourceNavigation {
	to: string;
	workspaceId: number;
	confirmationRequired: boolean;
}

function usePendingSourceTransition(
	pending: PendingSourceNavigation | null,
	setPending: (value: PendingSourceNavigation | null) => void,
	activeWorkspaceId: number | null,
	switchConfirm: { open: boolean },
	navigate: (to: string) => void,
) {
	const confirmationObservedRef = useRef(false);
	useEffect(() => {
		if (!pending) return;
		if (activeWorkspaceId === pending.workspaceId) {
			setPending(null);
			confirmationObservedRef.current = false;
			navigate(pending.to);
			return;
		}
		if (pending.confirmationRequired && switchConfirm.open) {
			confirmationObservedRef.current = true;
		} else if (
			pending.confirmationRequired &&
			confirmationObservedRef.current
		) {
			setPending(null);
			confirmationObservedRef.current = false;
		}
	}, [activeWorkspaceId, navigate, pending, setPending, switchConfirm.open]);
}

interface SourceNavigationRuntime {
	item: MyWorkNavigationTarget | null;
	activeWorkspaceId: number | null;
	attemptSwitchWorkspace: (workspaceId: number) => boolean;
	hasUnsavedCardEdits: boolean;
	hasActiveFocusSession: boolean;
	focusSessionHydrated: boolean;
	navigate: (to: string) => void;
	setPending: (value: PendingSourceNavigation | null) => void;
}

/** Returns false when Focus blocks the workspace switch. */
function executeMyWorkSourceNavigation({
	item,
	activeWorkspaceId,
	attemptSwitchWorkspace,
	hasUnsavedCardEdits,
	hasActiveFocusSession,
	focusSessionHydrated,
	navigate,
	setPending,
}: SourceNavigationRuntime): boolean {
	if (!item) return true;
	const plan = planMyWorkSourceNavigation(item, {
		activeWorkspaceId,
		targetWorkspaceId: item.workspaceId,
		hasUnsavedCardEdits,
		hasActiveFocusSession,
		focusSessionHydrated,
	});
	if (plan.guardState.status === "noop") {
		navigate(plan.to);
		return true;
	}
	if (!attemptSwitchWorkspace(item.workspaceId)) return false;
	if (
		plan.guardState.status === "switch" ||
		plan.guardState.status === "confirm-required"
	) {
		setPending({
			to: plan.to,
			workspaceId: item.workspaceId,
			confirmationRequired: plan.guardState.status === "confirm-required",
		});
	}
	return true;
}

/** Execute explicit source navigation only after the existing workspace guard. */
export function useMyWorkSourceNavigation(item: MyWorkNavigationTarget | null) {
	const navigate = useNavigate();
	const {
		activeWorkspaceId,
		attemptSwitchWorkspace,
		hasUnsavedCardEdits,
		hasActiveFocusSession,
		focusSessionHydrated,
		switchConfirm = { open: false },
	} = useWorkspace();
	const [pending, setPending] = useState<PendingSourceNavigation | null>(null);
	usePendingSourceTransition(
		pending,
		setPending,
		activeWorkspaceId,
		switchConfirm,
		navigate,
	);
	const handleSourceNavigation = useCallback(
		() =>
			executeMyWorkSourceNavigation({
				item,
				activeWorkspaceId,
				attemptSwitchWorkspace,
				hasUnsavedCardEdits,
				hasActiveFocusSession,
				focusSessionHydrated,
				navigate,
				setPending,
			}),
		[
			activeWorkspaceId,
			attemptSwitchWorkspace,
			focusSessionHydrated,
			hasActiveFocusSession,
			hasUnsavedCardEdits,
			item,
			navigate,
		],
	);
	return { handleSourceNavigation, pending: pending !== null };
}
