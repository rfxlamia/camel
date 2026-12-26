interface TrackerDetailDraftBarProps {
	saveError: string | null;
	saving: boolean;
	canSave: boolean;
	onDiscard: () => void;
	/** Without it the changes can only be discarded. */
	onSave?: () => void;
}

/** Shown only while there is something to save, so a read-only visit stays chrome-free. */
export default function TrackerDetailDraftBar({
	saveError,
	saving,
	canSave,
	onDiscard,
	onSave,
}: TrackerDetailDraftBarProps) {
	return (
		<div className="sticky bottom-0 z-10 mt-4 flex items-center gap-2 border-neutral-200 border-t bg-white/95 py-3 backdrop-blur-sm">
			<span className="text-neutral-600 text-xs">Unsaved changes</span>
			{saveError && (
				<p role="alert" className="mr-auto text-error-900 text-sm font-medium">
					{saveError}
				</p>
			)}
			<span className="ml-auto flex items-center gap-1.5">
				<button
					type="button"
					onClick={onDiscard}
					className="rounded-full px-2.5 py-1.5 text-neutral-600 text-sm transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
				>
					Discard
				</button>
				{onSave && (
					<button
						type="button"
						onClick={onSave}
						disabled={saving || !canSave}
						className="bg-ink px-3 py-1.5 text-sm text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow,translate] hover:bg-neutral-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:bg-neutral-100 disabled:text-neutral-500 disabled:shadow-none disabled:translate-y-0 disabled:cursor-not-allowed"
					>
						{saving ? "Saving…" : "Save"}
					</button>
				)}
			</span>
		</div>
	);
}
