import { useSyncExternalStore } from "react";
import { useInRouterContext, useSearchParams } from "react-router";
import type { MyWorkItem, MyWorkScope } from "../../shared/myWorkTypes";
import {
	getMyWorkMutationSnapshot,
	type MyWorkMutationSnapshot,
	myWorkMutationIdentity,
	subscribeToMyWorkMutations,
} from "../../shared/workItemMutations";
import type { MyWorkDoneActionProps } from "./MyWorkDoneAction";
import { ActionMessage, ActionReason } from "./MyWorkDoneActionParts";
import { MyWorkDoneToggle, TOGGLE_SLOT } from "./MyWorkDoneToggle";
import {
	createRowView,
	RowButton,
	type RowView,
	rowIdentity,
} from "./MyWorkRowParts";
import { useCelebrateOnce } from "./myWorkCelebration";
import { MARKED_DONE_FEEDBACK } from "./myWorkDoneActionState";
import { useMyWorkDoneAction } from "./useMyWorkDoneAction";

function useRowMutationSnapshot(
	item: MyWorkItem,
): MyWorkMutationSnapshot | undefined {
	const identity = myWorkMutationIdentity(item);
	return useSyncExternalStore(
		subscribeToMyWorkMutations,
		() => getMyWorkMutationSnapshot(identity),
		() => undefined,
	);
}

export interface MyWorkRowProps
	extends Partial<Omit<MyWorkDoneActionProps, "item">> {
	item: MyWorkItem;
	/** Called when the row's read-only selection action is activated. */
	onSelect?: (item: MyWorkItem) => void;
	/** Alias kept for callers that describe the row action as opening it. */
	onOpen?: (item: MyWorkItem) => void;
	/** Compact mode keeps the same metadata while tightening the mobile rhythm. */
	compact?: boolean;
	/** Scope controls whether a successful item is hidden or retained as Done. */
	scope?: MyWorkScope;
	/** Name the item's workspace (the list spans more than one). */
	showWorkspace?: boolean;
}

function activateRow(
	item: MyWorkItem,
	onSelect?: (item: MyWorkItem) => void,
	onOpen?: (item: MyWorkItem) => void,
) {
	if (onSelect) onSelect(item);
	else onOpen?.(item);
}

function RowShell({
	item,
	onSelect,
	onOpen,
	compact = false,
	scope = "active",
	showWorkspace = false,
	...actionProps
}: MyWorkRowProps & { scope: MyWorkScope }) {
	const snapshot = useRowMutationSnapshot(item);
	if (
		snapshot?.status === "unavailable" ||
		(scope === "active" &&
			(snapshot?.status === "pending" || snapshot?.status === "success"))
	) {
		return null;
	}
	const displayItem =
		scope === "all" && snapshot?.status === "success" ? snapshot.item : item;
	const view = createRowView(displayItem);
	return (
		<li
			data-testid={`my-work-row-${rowIdentity(item)}`}
			data-work-item-key={item.key}
			className="group/row relative overflow-hidden rounded-lg bg-white shadow-sm transition-colors hover:bg-primary-100/35 motion-reduce:transition-none"
		>
			<span
				data-testid="my-work-accent"
				className="absolute inset-y-0 left-0 w-0.5 bg-primary-600 opacity-0 transition-opacity motion-reduce:transition-none group-hover/row:opacity-100 group-has-[button:focus-visible]/row:opacity-100"
				aria-hidden
			/>
			<MyWorkRowBody
				item={displayItem}
				view={view}
				compact={compact}
				showWorkspace={showWorkspace}
				onActivate={() => activateRow(displayItem, onSelect, onOpen)}
				actionProps={actionProps}
			/>
		</li>
	);
}

/**
 * Toggle + open action, and the feedback strip under them. Rendered only once
 * RowShell has decided the row is visible, so the hooks run in a stable order.
 */
function MyWorkRowBody({
	item,
	view,
	compact,
	showWorkspace,
	onActivate,
	actionProps,
}: {
	item: MyWorkItem;
	view: RowView;
	compact: boolean;
	showWorkspace: boolean;
	onActivate: () => void;
	actionProps: Partial<Omit<MyWorkDoneActionProps, "item" | "className">>;
}) {
	const controller = useMyWorkDoneAction({ item, ...actionProps });
	const celebrating = useCelebrateOnce(myWorkMutationIdentity(item));
	// The in-flight reason stays screen-reader only; a visible line would flash.
	const visibleReason =
		!controller.hideButton && !controller.inFlight
			? controller.disabledReason
			: null;
	const reason = (
		<ActionReason
			reasonId={controller.reasonId}
			disabledReason={visibleReason}
		/>
	);
	// A row remounted after the click (All scope regroups it into Done) has
	// no local feedback; it announces once while its celebration plays.
	const message =
		controller.message ?? (celebrating ? MARKED_DONE_FEEDBACK : null);
	const showStrip = visibleReason !== null || message !== null;
	return (
		<>
			<div className="flex min-w-0 items-center gap-3 pl-3">
				<MyWorkDoneToggle
					controller={controller}
					group={view.group}
					celebrating={celebrating}
				/>
				<RowButton
					item={item}
					compact={compact}
					view={view}
					showWorkspace={showWorkspace}
					celebrating={celebrating}
					onActivate={onActivate}
				/>
			</div>
			{showStrip ? (
				<div
					data-testid="my-work-done-strip"
					className="flex gap-3 pr-4 pb-2 pl-3"
				>
					<span className={TOGGLE_SLOT} aria-hidden />
					<span className="flex min-w-0 flex-col gap-0.5">
						{reason}
						<ActionMessage message={message} />
					</span>
				</div>
			) : (
				reason
			)}
		</>
	);
}

function RoutedMyWorkRow(props: MyWorkRowProps) {
	const [searchParams] = useSearchParams();
	const scope: MyWorkScope =
		searchParams.get("scope") === "all" ? "all" : "active";
	return <RowShell {...props} scope={props.scope ?? scope} />;
}

/** A responsive work row with the shared My Work Mark done action. */
export default function MyWorkRow(props: MyWorkRowProps) {
	const inRouter = useInRouterContext();
	if (props.scope !== undefined || !inRouter) {
		return <RowShell {...props} scope={props.scope ?? "active"} />;
	}
	return <RoutedMyWorkRow {...props} />;
}
