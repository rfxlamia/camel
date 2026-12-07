import { useWorkspace } from "../../shared/WorkspaceContext";
import { PopoverShell } from "./shared";

export function WorkspaceSwitchConfirmation({
	placement = "right",
	onConfirm,
}: {
	placement?: "right" | "top";
	onConfirm?: () => void;
}) {
	const { switchConfirm, confirmPendingSwitch, cancelPendingSwitch } =
		useWorkspace();

	return (
		<PopoverShell
			open={switchConfirm.open}
			onCancel={cancelPendingSwitch}
			placement={placement}
			ariaLabel="Confirm workspace switch"
		>
			<p className="text-sm font-medium text-neutral-700">Switch workspace?</p>
			<p className="mt-1 text-xs text-neutral-500">
				You have unsaved card edits. They will be discarded.
			</p>
			<div className="mt-3 flex gap-2">
				<button
					type="button"
					onClick={cancelPendingSwitch}
					className="flex-1 rounded-full px-2.5 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
				>
					Cancel
				</button>
				<button
					type="button"
					onClick={() => {
						confirmPendingSwitch();
						onConfirm?.();
					}}
					className="flex-1 bg-ink px-2.5 py-1.5 text-xs text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow,translate] hover:bg-neutral-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
				>
					Switch
				</button>
			</div>
		</PopoverShell>
	);
}
