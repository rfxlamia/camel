import { Download, X } from "lucide-react";
import type { Ref } from "react";
import type { CardAttachment } from "../types";

export interface CardAttachmentPreviewDialogProps {
	attachment: CardAttachment;
	closeRef: Ref<HTMLButtonElement>;
	onClose: () => void;
}

export function CardAttachmentPreviewDialog({
	attachment,
	closeRef,
	onClose,
}: CardAttachmentPreviewDialogProps) {
	return (
		<div
			role="dialog"
			aria-modal="true"
			aria-label="Image preview"
			className="fixed inset-0 z-50 flex items-center justify-center bg-body/80 p-4 motion-reduce:animate-none"
			onClick={onClose}
		>
			<div
				className="relative max-h-[90vh] max-w-4xl rounded-lg bg-elevated p-3 shadow-lg"
				onClick={(event) => event.stopPropagation()}
			>
				<button
					ref={closeRef}
					type="button"
					onClick={onClose}
					className="absolute top-2 right-2 rounded-md p-1.5 text-disabled hover:bg-subtle hover:text-label focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
					aria-label="Close image preview"
				>
					<X size={18} aria-hidden />
				</button>
				<img
					src={attachment.originalUrl}
					alt={`Attachment ${attachment.id}`}
					className="max-h-[75vh] w-full object-contain"
				/>
				<div className="mt-3 flex justify-end">
					<a
						href={attachment.downloadUrl}
						download
						className="inline-flex items-center gap-1.5 rounded-pill border border-separator bg-subtle px-3 py-1.5 font-medium text-link-hover text-sm hover:bg-contrast focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
						aria-label="Download original"
					>
						<Download size={14} aria-hidden />
						Download original
					</a>
				</div>
			</div>
		</div>
	);
}

export interface CardAttachmentDeleteDialogProps {
	cancelRef: Ref<HTMLButtonElement>;
	deleting: boolean;
	onCancel: () => void;
	onConfirm: () => void;
}

export function CardAttachmentDeleteDialog({
	cancelRef,
	deleting,
	onCancel,
	onConfirm,
}: CardAttachmentDeleteDialogProps) {
	return (
		<div
			role="dialog"
			aria-modal="true"
			aria-label="Confirm attachment delete"
			className="fixed inset-0 z-50 flex items-center justify-center bg-body/50 p-4 motion-reduce:animate-none"
		>
			<div className="w-full max-w-sm rounded-lg border border-line bg-elevated p-4 shadow-lg">
				<h4 className="font-medium text-body text-sm">Delete this image?</h4>
				<p className="mt-1 text-muted text-sm">This cannot be undone.</p>
				<div className="mt-4 flex justify-end gap-2">
					<button
						ref={cancelRef}
						type="button"
						onClick={onCancel}
						className="rounded-pill border border-separator bg-subtle px-3 py-1.5 font-medium text-link-hover text-sm hover:bg-contrast focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
					>
						Cancel
					</button>
					<button
						type="button"
						onClick={onConfirm}
						disabled={deleting}
						className="bg-error-500 px-3 py-1.5 text-sm text-on-action rounded-pill font-semibold shadow-sm transition-[background-color,box-shadow,translate] hover:bg-error-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:bg-subtle disabled:text-disabled disabled:shadow-none disabled:translate-y-0 disabled:cursor-not-allowed"
					>
						Delete
					</button>
				</div>
			</div>
		</div>
	);
}
