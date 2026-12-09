import { AlignLeft } from "lucide-react";

export interface AddCardDetailChipsProps {
	description: string;
	descriptionError?: string;
	onEditDescription: () => void;
	onClearDescription: () => void;
}

const PREVIEW_LENGTH = 40;

function preview(text: string): string {
	const singleLine = text.trim().replace(/\s+/g, " ");
	return singleLine.length > PREVIEW_LENGTH
		? `${singleLine.slice(0, PREVIEW_LENGTH)}…`
		: singleLine;
}

/** Chips for the `@` menu details (description) that sit outside the metadata draft. */
export function AddCardDetailChips({
	description,
	descriptionError,
	onEditDescription,
	onClearDescription,
}: AddCardDetailChipsProps) {
	if (description.trim() === "") return null;

	const label = `Description: ${preview(description)}`;
	const tone = descriptionError
		? "bg-error-100 text-error-900"
		: "bg-primary-100 text-primary-800";
	return (
		<div className="mt-2 flex flex-wrap items-center gap-1.5">
			<span
				className={`inline-flex max-w-full items-center gap-0.5 rounded-full py-0.5 pr-1 pl-2 text-xs focus-within:ring-2 focus-within:ring-primary-600 ${tone}`}
			>
				<button
					type="button"
					aria-label={
						descriptionError ? `${label}. ${descriptionError}` : label
					}
					aria-invalid={descriptionError ? true : undefined}
					onClick={onEditDescription}
					className="flex min-w-0 items-center gap-1 focus:outline-none"
				>
					<AlignLeft size={12} className="shrink-0" aria-hidden />
					<span className="max-w-40 truncate">{preview(description)}</span>
				</button>
				<button
					type="button"
					aria-label="Remove description"
					onClick={onClearDescription}
					className="shrink-0 rounded-full px-1 leading-none opacity-50 transition hover:bg-black/10 hover:opacity-100"
				>
					×
				</button>
			</span>
		</div>
	);
}
