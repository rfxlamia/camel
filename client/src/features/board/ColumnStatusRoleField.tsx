import { useId } from "react";
import { Select } from "../../shared/ui";
import type { ColumnStatusRole } from "./boardTypes";

/** A column's effective status slot: its role, or Done (#284). */
export type ColumnStatusSlot = ColumnStatusRole | "done";

const OPTIONS: { value: ColumnStatusSlot; label: string; help: string }[] = [
	{
		value: "backlog",
		label: "Backlog",
		help: "Cards here show as Backlog in Tracker and count as Not started in My Work.",
	},
	{
		value: "todo",
		label: "Todo",
		help: "Cards here show as Todo in Tracker and count as Not started in My Work.",
	},
	{
		value: "in_progress",
		label: "In Progress",
		help: "Cards here show as In Progress in Tracker and My Work.",
	},
	{
		value: "done",
		label: "Done",
		help: "Cards moved here will be marked as completed",
	},
];

interface ColumnStatusRoleFieldProps {
	value: ColumnStatusSlot;
	onChange: (value: ColumnStatusSlot) => void;
	/** The statuses the server would refuse, with why (#472). */
	refusals?: Partial<Record<ColumnStatusSlot, string>>;
}

export default function ColumnStatusRoleField({
	value,
	onChange,
	refusals = {},
}: ColumnStatusRoleFieldProps) {
	const reasonId = useId();
	const [reason] = Object.values(refusals);
	const help = OPTIONS.find((option) => option.value === value)?.help;
	return (
		<>
			<label className="block">
				<span className="text-xs font-medium text-neutral-700">Status</span>
				<Select
					variant="compact"
					className="w-full"
					value={value}
					aria-describedby={reason ? reasonId : undefined}
					onChange={(e) => onChange(e.target.value as ColumnStatusSlot)}
				>
					{OPTIONS.map((option) => (
						<option
							key={option.value}
							value={option.value}
							disabled={option.value in refusals}
						>
							{option.label}
						</option>
					))}
				</Select>
			</label>
			<p className="-mt-1 text-xs text-neutral-500">{help}</p>
			{reason && (
				<p id={reasonId} className="-mt-1 text-xs text-neutral-600">
					{reason}
				</p>
			)}
		</>
	);
}
