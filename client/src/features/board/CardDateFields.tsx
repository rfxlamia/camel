import { inputBaseClass, inputOkClass } from "../../shared/atomClasses";

function DateRow({
	label,
	value,
	onChange,
}: {
	label: string;
	value: string | null;
	onChange: (value: string | null) => void;
}) {
	return (
		<label className="flex flex-wrap items-center gap-2">
			<span className="text-sm font-medium text-neutral-700">{label}</span>
			<input
				type="date"
				className={`px-2 py-1 text-sm ${inputBaseClass} ${inputOkClass}`}
				value={value ?? ""}
				onChange={(e) =>
					onChange(e.target.value === "" ? null : e.target.value)
				}
			/>
		</label>
	);
}

/**
 * A card's start and due dates as native date inputs, which keyboard users
 * can edit directly. The Start row appears only with `onStartDateChange`.
 */
export default function CardDateFields({
	startDate = null,
	onStartDateChange,
	dueDate = null,
	onDueDateChange,
}: {
	startDate?: string | null;
	onStartDateChange?: (startDate: string | null) => void;
	dueDate?: string | null;
	onDueDateChange: (dueDate: string | null) => void;
}) {
	return (
		<>
			{onStartDateChange && (
				<DateRow
					label="Start date"
					value={startDate}
					onChange={onStartDateChange}
				/>
			)}
			<DateRow label="Due date" value={dueDate} onChange={onDueDateChange} />
		</>
	);
}
