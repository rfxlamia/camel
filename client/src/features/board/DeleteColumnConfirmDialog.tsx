// #472 (R5): deleting a column. An empty one asks once; otherwise the member
// chooses what happens to its cards and then confirms the result.
import { useCallback, useEffect, useRef, useState } from "react";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { ModalDialog } from "../../shared/ModalDialog";
import { deleteRefusal } from "./boardErrors";
import {
	type ColumnDeletionPreview,
	choicesIn,
	type DeletionConfirmation,
	deletionResult,
	statusChange,
} from "./columnDeletion";
import { DeletionChecklist } from "./DeletionChecklist";

export interface DeleteColumnConfirmDialogProps {
	columnTitle: string;
	loadPreview: () => Promise<ColumnDeletionPreview>;
	/**
	 * Performs the deletion, without a confirmation for an empty column. Must
	 * reject when the deletion fails; this dialog then says why and stays open.
	 */
	onConfirm: (confirmation?: DeletionConfirmation) => Promise<void>;
	onClose: () => void;
}

/** The server asks again about a column that changed. */
const ASK_AGAIN = new Set(["column_deletion_preview", "completed_ancestors"]);

const dangerClass =
	"rounded-pill bg-error-500 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-error-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:bg-subtle disabled:text-disabled disabled:shadow-none";

export default function DeleteColumnConfirmDialog({
	columnTitle,
	loadPreview,
	onConfirm,
	onClose,
}: DeleteColumnConfirmDialogProps) {
	const [preview, setPreview] = useState<ColumnDeletionPreview | null>(null);
	const [checked, setChecked] = useState<Set<number>>(new Set());
	const [toColumnId, setToColumnId] = useState<number | null>(null);
	const [confirming, setConfirming] = useState(false);
	const [deleting, setDeleting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const loader = useRef(loadPreview);
	loader.current = loadPreview;
	const cancelRef = useRef<HTMLButtonElement>(null);

	const load = useCallback(async () => {
		setPreview(null);
		try {
			setPreview(await loader.current());
		} catch (err) {
			setError(
				deleteRefusal(err) ?? "Couldn't read the column. Close and try again.",
			);
		}
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	const choices = preview && choicesIn(preview, checked, toColumnId);
	const empty = preview?.cards.length === 0;
	const summary = empty || confirming;
	const note =
		choices &&
		preview &&
		statusChange(preview, choices.move, choices.destination);

	async function remove() {
		if (!preview || !choices) return;
		setDeleting(true);
		setError(null);
		try {
			await onConfirm(
				empty
					? undefined
					: {
							token: preview.token,
							moveCardIds: choices.move.map((card) => card.id),
							toColumnId: choices.destination?.id,
						},
			);
		} catch (err) {
			setDeleting(false);
			const code = (err as { code?: string }).code ?? "";
			if (ASK_AGAIN.has(code)) {
				setConfirming(false);
				setError("The column changed in the meantime. Check the cards again.");
				await load();
				return;
			}
			setError(deleteRefusal(err) ?? "Couldn't delete the column. Try again.");
			return;
		}
		onClose();
	}

	return (
		<ModalDialog
			title={`Delete ${columnTitle}?`}
			busy={deleting}
			onClose={onClose}
			initialFocusRef={cancelRef}
		>
			{error && (
				<p role="alert" className="mt-3 text-error-900 text-sm">
					{error}
				</p>
			)}
			{!preview && !error && (
				<p className="mt-3 text-muted text-sm">Reading the column…</p>
			)}
			{preview && empty && (
				<p className="mt-3 text-muted text-sm">
					This column has no cards. This cannot be undone.
				</p>
			)}
			{preview && !summary && (
				<DeletionChecklist
					preview={preview}
					checked={checked}
					toColumnId={toColumnId}
					onCheck={setChecked}
					onDestination={setToColumnId}
				/>
			)}
			{preview && choices && !empty && confirming && (
				<ul className="mt-3 space-y-1 text-sm">
					{deletionResult(preview, choices.move, choices.destination).map(
						(line) => (
							<li key={line}>{line}</li>
						),
					)}
					<li className="text-muted">This cannot be undone.</li>
				</ul>
			)}
			{note && <p className="mt-2 text-sm text-warning-900">{note}</p>}
			<div className="mt-4 flex justify-end gap-2">
				<button
					ref={cancelRef}
					type="button"
					onClick={onClose}
					disabled={deleting}
					className={buttonSecondaryClass}
				>
					Cancel
				</button>
				{confirming && !empty && (
					<button
						type="button"
						onClick={() => setConfirming(false)}
						disabled={deleting}
						className={buttonSecondaryClass}
					>
						Back
					</button>
				)}
				{preview && !summary ? (
					<button
						type="button"
						key="continue"
						onClick={() => {
							setError(null);
							setConfirming(true);
						}}
						disabled={!choices?.ready}
						className={buttonSecondaryClass}
					>
						Continue
					</button>
				) : (
					<button
						type="button"
						key="delete"
						onClick={() => void remove()}
						disabled={!preview || !choices?.ready || deleting}
						className={dangerClass}
					>
						{deleting ? "Deleting..." : "Delete column"}
					</button>
				)}
			</div>
		</ModalDialog>
	);
}
