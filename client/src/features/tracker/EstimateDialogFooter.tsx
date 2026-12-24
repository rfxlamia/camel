import {
	primaryButtonClass,
	secondaryButtonClass,
} from "./trackerDialogButtons";

/** The error of an estimate dialog, Cancel, and the submit button. */
export function EstimateDialogFooter({
	errorId,
	error,
	saving,
	confirmLabel,
	onClose,
}: {
	errorId: string;
	error: string | null;
	saving: boolean;
	confirmLabel: string;
	onClose: () => void;
}) {
	return (
		<>
			{error && (
				<p id={errorId} role="alert" className="mt-3 text-error-700 text-sm">
					{error}
				</p>
			)}
			<div className="mt-4 flex flex-wrap justify-end gap-2">
				<button
					type="button"
					aria-disabled={saving}
					onClick={() => {
						if (!saving) onClose();
					}}
					className={secondaryButtonClass}
				>
					Cancel
				</button>
				<button
					type="submit"
					aria-disabled={saving}
					className={primaryButtonClass}
				>
					{saving ? "Saving…" : confirmLabel}
				</button>
			</div>
		</>
	);
}
