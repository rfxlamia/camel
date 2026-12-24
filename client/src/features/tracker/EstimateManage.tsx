import { useState } from "react";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import {
	divideItemEstimate,
	switchEstimateSource,
} from "../../shared/workItemMutations";
import { EstimateAskDialog } from "./EstimateAskDialog";
import { EstimateDivideDialog } from "./EstimateDivideDialog";
import { EstimateSourceDialog } from "./EstimateSourceDialog";
import type { ItemEstimate, WorkItem } from "./trackerTypes";
import type { PreviewProps } from "./useEstimatePreview";

type Action = "divide" | "switch" | "ask";

const buttonClass = `${buttonSecondaryClass} any-pointer-coarse:min-h-11`;

/** What a manager can do with a whole estimate; each opens a dialog. */
export function EstimateManage({
	workspaceId,
	item,
	estimate,
	onClosed,
	...preview
}: {
	workspaceId: number;
	item: WorkItem;
	estimate: ItemEstimate;
	/** Called after a dialog went, whose button may be gone too. */
	onClosed: () => void;
} & Pick<PreviewProps, "reload" | "onSaved" | "onImpossible">) {
	const [open, setOpen] = useState<{
		action: Action;
		opened: ItemEstimate;
	} | null>(null);
	const close = () => {
		setOpen(null);
		onClosed();
	};
	const start = (action: Action) => setOpen({ action, opened: estimate });
	const { source, people, subtasks, canAsk } = estimate;
	const bySubtasks = source === "subtasks";
	const canSwitch = !item.parent && (bySubtasks || subtasks.length > 0);
	const canDivide = !bySubtasks && people.length > 1;
	const dialog: PreviewProps | null = open && {
		opened: open.opened,
		reload: preview.reload,
		onSaved: (saved) => {
			preview.onSaved(saved);
			close();
		},
		onImpossible: (reason) => {
			preview.onImpossible(reason);
			close();
		},
		onClose: close,
	};

	return (
		<>
			{(canAsk || canDivide || canSwitch) && (
				<div className="mt-3 flex flex-wrap gap-2">
					{canAsk && (
						<button
							type="button"
							className={buttonClass}
							onClick={() => start("ask")}
						>
							Ask for estimates
						</button>
					)}
					{canDivide && (
						<button
							type="button"
							className={buttonClass}
							onClick={() => start("divide")}
						>
							Divide equally
						</button>
					)}
					{canSwitch && (
						<button
							type="button"
							className={buttonClass}
							onClick={() => start("switch")}
						>
							{bySubtasks
								? "Count assignees instead"
								: "Count Subtasks instead"}
						</button>
					)}
				</div>
			)}
			{open?.action === "ask" && (
				<EstimateAskDialog
					workspaceId={workspaceId}
					scope={{ key: item.key }}
					onAsked={() => void preview.reload()}
					onClose={close}
				/>
			)}
			{dialog && open?.action === "divide" && (
				<EstimateDivideDialog
					{...dialog}
					onDivide={(body) => divideItemEstimate(workspaceId, item.key, body)}
				/>
			)}
			{dialog && open?.action === "switch" && (
				<EstimateSourceDialog
					{...dialog}
					onSwitch={(body) => switchEstimateSource(workspaceId, item.key, body)}
				/>
			)}
		</>
	);
}
