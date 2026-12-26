import { useRef } from "react";
import { ModalDialog } from "../../shared/ModalDialog";
import {
	primaryButtonClass,
	secondaryButtonClass,
} from "./trackerDialogButtons";

/** Asks before the drawer closes over something that could not be saved. */
export function EpicLeaveDialog({
	reason,
	onStay,
	onDiscard,
}: {
	reason: string;
	onStay: () => void;
	onDiscard: () => void;
}) {
	const keepRef = useRef<HTMLButtonElement>(null);
	return (
		<ModalDialog
			title="Leave with unsaved changes?"
			busy={false}
			onClose={onStay}
			initialFocusRef={keepRef}
		>
			<p className="mt-2 text-muted text-sm">{reason}</p>
			<div className="mt-4 flex flex-wrap justify-end gap-2">
				<button
					type="button"
					onClick={onDiscard}
					className={secondaryButtonClass}
				>
					Discard changes
				</button>
				<button
					ref={keepRef}
					type="button"
					onClick={onStay}
					className={primaryButtonClass}
				>
					Keep editing
				</button>
			</div>
		</ModalDialog>
	);
}
