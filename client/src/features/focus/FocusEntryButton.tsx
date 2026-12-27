import { useNavigate } from "react-router";
import { useWorkspace } from "../../shared/WorkspaceContext";
import type { WorkItemSource } from "../../types";
import { useFocusTaskChoice } from "./useFocusTaskChoice";

export type FocusEntryButtonProps = {
	source: WorkItemSource;
	taskId: number;
	taskKey?: string | null;
	/** Decides whether and when `start` runs, for example after a question. */
	beforeStart?: (start: () => void) => void;
	/** Right before it goes to the Focus page. */
	onLeave?: () => void;
};

export default function FocusEntryButton(props: FocusEntryButtonProps) {
	const { focusModeEnabled } = useWorkspace();
	if (!focusModeEnabled) {
		return null;
	}
	return <FocusEntryButtonInner {...props} />;
}

function FocusEntryButtonInner({
	source,
	taskId,
	beforeStart = (start) => start(),
	onLeave,
}: FocusEntryButtonProps) {
	const navigate = useNavigate();
	const { choose, pending, dialog } = useFocusTaskChoice({
		onOpened: () => {
			onLeave?.();
			navigate("/focus");
		},
	});

	return (
		<>
			<button
				data-focus-entry
				type="button"
				disabled={pending}
				onClick={() => beforeStart(() => void choose(source, taskId))}
				className="rounded-full border border-neutral-300 bg-neutral-100 px-3 py-1.5 text-sm font-medium text-primary-700 hover:bg-neutral-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed disabled:opacity-60"
			>
				Focus on this task
			</button>
			{dialog}
		</>
	);
}
