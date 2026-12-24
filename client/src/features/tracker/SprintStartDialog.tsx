import { useId, useRef } from "react";
import {
	buttonPrimaryClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import { ModalDialog } from "../../shared/ModalDialog";

const nameList = new Intl.ListFormat("en", { type: "conjunction" });

export interface SprintStartDialogProps {
	sprintName: string;
	/** Who was asked for an estimate and has not answered. */
	names: string[];
	onStart: () => void;
	onCancel: () => void;
}

/** Says whose estimates are missing before a sprint starts (#410). */
export function SprintStartDialog({
	sprintName,
	names,
	onStart,
	onCancel,
}: SprintStartDialogProps) {
	const textId = useId();
	const cancelRef = useRef<HTMLButtonElement>(null);
	return (
		<ModalDialog
			title={`Start ${sprintName}?`}
			busy={false}
			onClose={onCancel}
			initialFocusRef={cancelRef}
		>
			<p id={textId} className="mt-2 text-muted text-sm wrap-anywhere">
				{nameList.format(names)} {names.length === 1 ? "was" : "were"} asked for
				estimates in this sprint and still {names.length === 1 ? "has" : "have"}{" "}
				some to submit.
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
					onClick={onStart}
					className={`${buttonPrimaryClass} any-pointer-coarse:min-h-11`}
				>
					Start anyway
				</button>
			</div>
		</ModalDialog>
	);
}
