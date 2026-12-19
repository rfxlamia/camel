import { Input, Select } from "../../shared/ui";
import type {
	CompletionPreset,
	CompletionSelection,
} from "./doneCompletionFilter";

const OPTIONS: ReadonlyArray<readonly [CompletionPreset, string]> = [
	["semua", "Semua"],
	["hari-ini", "Hari ini"],
	["kemarin", "Kemarin"],
	["minggu-ini", "Minggu ini"],
	["rentang", "Rentang tanggal"],
];

export default function DoneColumnFilter({
	value,
	onChange,
}: {
	value: CompletionSelection;
	onChange: (next: CompletionSelection) => void;
}) {
	return (
		<div className="mt-2 flex flex-col gap-2">
			<Select
				variant="compact"
				className="w-full"
				aria-label="Completion date"
				value={value.preset}
				onChange={(event) =>
					onChange({
						...value,
						preset: event.target.value as CompletionPreset,
					})
				}
			>
				{OPTIONS.map(([preset, label]) => (
					<option key={preset} value={preset}>
						{label}
					</option>
				))}
			</Select>
			{value.preset === "rentang" && (
				<div className="grid grid-cols-2 gap-2">
					<Input
						variant="compact"
						className="w-full"
						type="date"
						aria-label="Completion range start"
						value={value.start ?? ""}
						onChange={(event) =>
							onChange({ ...value, start: event.target.value })
						}
					/>
					<Input
						variant="compact"
						className="w-full"
						type="date"
						aria-label="Completion range end"
						value={value.end ?? ""}
						onChange={(event) =>
							onChange({ ...value, end: event.target.value })
						}
					/>
				</div>
			)}
		</div>
	);
}
