import { useEffect, useState } from "react";

export interface DeleteColumnConfirmDialogProps {
	columnTitle: string;
	taskCount: number;
	/** Counted by the server, so hidden Subtasks are included (#476). */
	subtaskCount: number;
	/**
	 * Performs the deletion. Must reject when the deletion itself fails so the
	 * dialog can stay open for a retry; post-deletion refresh failures are
	 * handled (and toasted) by the parent and must not keep the dialog open.
	 */
	onConfirm: () => Promise<void>;
	onClose: () => void;
}

function plural(count: number, noun: string) {
	return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** The server deletes a column together with its cards. */
function deletionText(taskCount: number, subtaskCount: number) {
	const cards = [
		taskCount > 0 && plural(taskCount, "task"),
		subtaskCount > 0 && plural(subtaskCount, "subtask"),
	].filter(Boolean);
	return cards.length === 0
		? "This column has no cards. This cannot be undone."
		: `This also permanently deletes ${cards.join(" and ")} in this column, with their attachments. This cannot be undone.`;
}

export default function DeleteColumnConfirmDialog({
	columnTitle,
	taskCount,
	subtaskCount,
	onConfirm,
	onClose,
}: DeleteColumnConfirmDialogProps) {
	const [deleting, setDeleting] = useState(false);

	useEffect(() => {
		function onKeyDown(e: KeyboardEvent) {
			if (e.key === "Escape") onClose();
		}
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, [onClose]);

	async function handleDelete() {
		setDeleting(true);
		try {
			await onConfirm();
		} catch {
			// Deletion failed (the parent already toasted). Keep the dialog open
			// so the user can retry.
			setDeleting(false);
			return;
		}
		// Deletion succeeded (refresh failures were surfaced by the parent).
		onClose();
	}

	return (
		<div
			className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
			role="dialog"
			aria-modal="true"
			aria-labelledby="confirm-delete-column-title"
			onClick={onClose}
		>
			<div
				className="w-full max-w-sm rounded-lg bg-white p-4 shadow-lg"
				onClick={(e) => e.stopPropagation()}
				onKeyDown={(e) => e.stopPropagation()}
			>
				<p
					id="confirm-delete-column-title"
					className="font-medium text-neutral-800"
				>
					Delete {columnTitle}?
				</p>
				<p className="mt-1 text-sm text-neutral-500">
					{deletionText(taskCount, subtaskCount)}
				</p>
				<div className="mt-4 flex gap-2">
					<button
						type="button"
						onClick={onClose}
						className="flex-1 rounded-full border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-100"
					>
						Cancel
					</button>
					<button
						type="button"
						onClick={() => void handleDelete()}
						disabled={deleting}
						aria-label="Confirm delete column"
						className="flex-1 bg-error-500 px-3 py-1.5 text-sm text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow,translate] hover:bg-error-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:bg-neutral-100 disabled:text-neutral-500 disabled:shadow-none disabled:translate-y-0 disabled:cursor-not-allowed"
					>
						{deleting ? "Deleting..." : "Delete"}
					</button>
				</div>
			</div>
		</div>
	);
}
