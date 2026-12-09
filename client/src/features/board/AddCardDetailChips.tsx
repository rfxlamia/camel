import { AlignLeft, ListChecks } from "lucide-react";
import type { ReactNode } from "react";

export interface AddCardDetailChipsProps {
	description: {
		value: string;
		error?: string;
		onEdit: () => void;
		onClear: () => void;
	};
	checklist: {
		count: number;
		error?: string;
		onEdit: () => void;
		onClear: () => void;
	};
}

const PREVIEW_LENGTH = 40;

function preview(text: string): string {
	const singleLine = text.trim().replace(/\s+/g, " ");
	return singleLine.length > PREVIEW_LENGTH
		? `${singleLine.slice(0, PREVIEW_LENGTH)}…`
		: singleLine;
}

export function checklistCountLabel(count: number): string {
	return `${count} ${count === 1 ? "item" : "items"}`;
}

function DetailChip({
	field,
	text,
	icon,
	error,
	clearLabel,
	onEdit,
	onClear,
}: {
	field: string;
	text: string;
	icon: ReactNode;
	error?: string;
	clearLabel: string;
	onEdit: () => void;
	onClear: () => void;
}) {
	const label = `${field}: ${text}`;
	const tone = error
		? "bg-error-100 text-error-900"
		: "bg-primary-100 text-primary-800";
	return (
		<span
			className={`inline-flex max-w-full items-center gap-0.5 rounded-full py-0.5 pr-1 pl-2 text-xs focus-within:ring-2 focus-within:ring-primary-600 ${tone}`}
		>
			<button
				type="button"
				aria-label={error ? `${label}. ${error}` : label}
				aria-invalid={error ? true : undefined}
				onClick={onEdit}
				className="flex min-w-0 items-center gap-1 focus:outline-none"
			>
				{icon}
				<span className="max-w-40 truncate">{text}</span>
			</button>
			<button
				type="button"
				aria-label={clearLabel}
				onClick={onClear}
				className="shrink-0 rounded-full px-1 leading-none opacity-50 transition hover:bg-black/10 hover:opacity-100"
			>
				×
			</button>
		</span>
	);
}

/** Chips for the `@` menu details that sit outside the metadata draft. */
export function AddCardDetailChips({
	description,
	checklist,
}: AddCardDetailChipsProps) {
	const hasDescription = description.value.trim() !== "";
	const hasChecklist = checklist.count > 0;
	if (!hasDescription && !hasChecklist) return null;

	return (
		<div className="mt-2 flex flex-wrap items-center gap-1.5">
			{hasDescription ? (
				<DetailChip
					field="Description"
					text={preview(description.value)}
					icon={<AlignLeft size={12} className="shrink-0" aria-hidden />}
					error={description.error}
					clearLabel="Remove description"
					onEdit={description.onEdit}
					onClear={description.onClear}
				/>
			) : null}
			{hasChecklist ? (
				<DetailChip
					field="Checklist"
					text={checklistCountLabel(checklist.count)}
					icon={<ListChecks size={12} className="shrink-0" aria-hidden />}
					error={checklist.error}
					clearLabel="Remove checklist"
					onEdit={checklist.onEdit}
					onClear={checklist.onClear}
				/>
			) : null}
		</div>
	);
}
