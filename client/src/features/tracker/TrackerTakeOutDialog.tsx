import { useId, useRef } from "react";
import {
	buttonPrimaryClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import { ModalDialog } from "../../shared/ModalDialog";

interface Props {
	taskKey: string;
	sprintName: string;
	onConfirm: () => void;
	onCancel: () => void;
}

/** Asks before a completed Task leaves a running sprint (#409, S3.7b). */
export function TrackerTakeOutDialog({
	taskKey,
	sprintName,
	onConfirm,
	onCancel,
}: Props) {
	const textId = useId();
	const cancelRef = useRef<HTMLButtonElement>(null);
	return (
		<ModalDialog
			title={`Take ${taskKey} out of ${sprintName}?`}
			busy={false}
			onClose={onCancel}
			initialFocusRef={cancelRef}
		>
			<p id={textId} className="mt-2 text-muted text-sm">
				It is completed, so it will no longer count as a result of this sprint.
				To add it to a sprint again, reopen it first.
			</p>
			<div className="mt-4 flex flex-wrap justify-end gap-2">
				<button
					ref={cancelRef}
					type="button"
					aria-describedby={textId}
					onClick={onCancel}
					className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
				>
					Cancel
				</button>
				<button
					type="button"
					onClick={onConfirm}
					className={`${buttonPrimaryClass} any-pointer-coarse:min-h-11`}
				>
					Take out
				</button>
			</div>
		</ModalDialog>
	);
}
