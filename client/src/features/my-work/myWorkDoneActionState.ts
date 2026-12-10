import type { MyWorkItem } from "../../shared/myWorkTypes";
import {
	beginMyWorkMutation,
	getMyWorkMutationSnapshot,
	type MyWorkMutationSnapshot,
	mergeMyWorkMutationResult,
	settleMyWorkMutation,
} from "../../shared/workItemMutations";
import {
	type ActionState,
	feedback,
	isUnavailableError,
	isVersionConflict,
	MARKED_DONE_FEEDBACK,
	type MyWorkDoneFeedback,
} from "./myWorkDoneFeedback";

export {
	type ActionState,
	isUnavailableError,
	isVersionConflict,
	MARKED_DONE_FEEDBACK,
	type MyWorkDoneFeedback,
};

export type MyWorkDoneMutation = (
	workspaceId: number,
	item: MyWorkItem,
	version: number,
) => Promise<MyWorkItem>;

export function unavailableReason(item: MyWorkItem): string | null {
	if (item.canMarkDone === true && item.markDoneReason === null) return null;
	switch (item.markDoneReason) {
		case "missing_done_mapping":
			return "Mark done is unavailable because no done mapping or done status is configured for this workspace.";
		case "terminal":
			return "Mark done is unavailable because this item is already in a terminal state.";
		case "pending":
			return "Mark done is unavailable because another Mark done request is pending/in progress.";
		default:
			return "Mark done is unavailable for this item.";
	}
}

function invokeCallback<T extends unknown[]>(
	callback: ((...args: T) => void | Promise<void>) | undefined,
	...args: T
): void {
	if (!callback) return;
	try {
		void Promise.resolve(callback(...args)).catch(() => {
			// Presentation callbacks cannot change the mutation outcome.
		});
	} catch {
		// Presentation callbacks cannot change the mutation outcome.
	}
}

async function refreshSafely(
	onRefresh: (() => void | Promise<void>) | undefined,
): Promise<void> {
	if (!onRefresh) return;
	try {
		await onRefresh();
	} catch {
		// Keep the mutation error visible when refresh itself fails.
	}
}

type MutationRun = {
	item: MyWorkItem;
	sequence: number;
	execute: MyWorkDoneMutation;
	setState: (state: ActionState) => void;
	onSuccess?: (item: MyWorkItem) => void | Promise<void>;
	onRollback?: (item: MyWorkItem, error: unknown) => void | Promise<void>;
	onRefresh?: () => void | Promise<void>;
	onUnavailable?: (item: MyWorkItem, error: unknown) => void | Promise<void>;
};

async function runMutation({
	item,
	sequence,
	execute,
	setState,
	onSuccess,
	onRollback,
	onRefresh,
	onUnavailable,
}: MutationRun): Promise<void> {
	try {
		const response = await execute(item.workspaceId, item, item.version);
		const updated = mergeMyWorkMutationResult(item, response);
		if (!settleMyWorkMutation(item, sequence, "success", updated)) return;
		setState({ status: "success", item: updated });
		invokeCallback(onSuccess, updated);
	} catch (error: unknown) {
		const unavailable = isUnavailableError(error);
		if (
			!settleMyWorkMutation(
				item,
				sequence,
				unavailable ? "unavailable" : "failure",
				item,
				error,
			)
		)
			return;
		setState({ status: "failure", unavailable, error });
		if (unavailable) invokeCallback(onUnavailable, item, error);
		else invokeCallback(onRollback, item, error);
		await refreshSafely(onRefresh);
	}
}

function visibleActionState(
	state: ActionState,
	snapshot: MyWorkMutationSnapshot | undefined,
): ActionState {
	if (state.status !== "idle") return state;
	// A row remounted after Mark done (All scope regroups it) has no local
	// state; the shared snapshot still says what happened.
	if (snapshot?.status === "failure")
		return { status: "failure", unavailable: false, error: snapshot.error };
	if (snapshot?.status === "success")
		return { status: "success", item: snapshot.item };
	return state;
}

function disabledReason(
	item: MyWorkItem,
	state: ActionState,
	inFlight: boolean,
	completed: boolean,
): string | null {
	if (state.status === "failure" && state.unavailable) {
		return "Mark done is unavailable because this item is no longer assigned to you.";
	}
	if (completed)
		return "Mark done is unavailable because this item is already done.";
	return (
		unavailableReason(item) ??
		(inFlight
			? "Mark done is unavailable because another Mark done request is in progress."
			: null)
	);
}

type MutationClickOptions = {
	item: MyWorkItem;
	identity: string;
	pending: boolean;
	state: ActionState;
	setState: (state: ActionState) => void;
	execute: MyWorkDoneMutation;
	onOptimisticRemove?: (item: MyWorkItem) => void;
	onSuccess?: (item: MyWorkItem) => void | Promise<void>;
	onRollback?: (item: MyWorkItem, error: unknown) => void | Promise<void>;
	onRefresh?: () => void | Promise<void>;
	onUnavailable?: (item: MyWorkItem, error: unknown) => void | Promise<void>;
};

export function createMutationClickHandler({
	item,
	identity,
	pending,
	state,
	setState,
	execute,
	onOptimisticRemove,
	onSuccess,
	onRollback,
	onRefresh,
	onUnavailable,
}: MutationClickOptions): () => void {
	return () => {
		const current = getMyWorkMutationSnapshot(identity);
		if (
			pending ||
			state.status === "pending" ||
			state.status === "success" ||
			current?.status === "pending" ||
			unavailableReason(item) !== null
		)
			return;
		const sequence = beginMyWorkMutation(item);
		setState({ status: "pending" });
		invokeCallback(onOptimisticRemove, item);
		void runMutation({
			item,
			sequence,
			execute,
			setState,
			onSuccess,
			onRollback,
			onRefresh,
			onUnavailable,
		});
	};
}

type ControllerStateOptions = {
	item: MyWorkItem;
	state: ActionState;
	snapshot: MyWorkMutationSnapshot | undefined;
	pending: boolean;
	identity: string;
	reasonId: string;
	handleClick: () => void;
};

export function buildActionController({
	item,
	state,
	snapshot,
	pending,
	identity,
	reasonId,
	handleClick,
}: ControllerStateOptions) {
	const visibleState = visibleActionState(state, snapshot);
	const inFlight =
		pending ||
		visibleState.status === "pending" ||
		snapshot?.status === "pending";
	const completed = visibleState.status === "success";
	return {
		identity,
		reasonId,
		handleClick,
		inFlight,
		completed,
		hideButton: completed || item.markDoneReason === "terminal",
		disabledReason: disabledReason(item, visibleState, inFlight, completed),
		// The snapshot keeps a remounted row done, but "Marked done." is only
		// announced for the click itself (the row adds it while celebrating).
		message: feedback(
			state.status === "idle" && snapshot?.status === "success"
				? state
				: visibleState,
		),
	};
}
