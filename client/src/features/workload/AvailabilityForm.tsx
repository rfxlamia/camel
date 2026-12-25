import { type FormEvent, useId, useState } from "react";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { FormField, Input } from "../../shared/ui";
import { parseHours } from "./capacityHours";
import type { AvailabilityException } from "./workloadTypes";

interface Props {
	onAdd: (exception: Omit<AvailabilityException, "id">) => Promise<void>;
}

/** Add leave or a shorter day for yourself. */
export function AvailabilityForm({ onAdd }: Props) {
	const id = useId();
	const [startDate, setStartDate] = useState("");
	const [endDate, setEndDate] = useState("");
	const [hours, setHours] = useState("0");
	const [saving, setSaving] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);

	const parsed = parseHours(hours);
	const minutes = parsed.ok ? parsed.minutes : null;
	const end = endDate || startDate;
	const problem =
		minutes === null || minutes > 1440
			? "Enter hours a day from 0 to 24."
			: startDate && end < startDate
				? "The end date is before the start date."
				: null;

	async function submit(event: FormEvent) {
		event.preventDefault();
		if (!startDate || problem || minutes === null || saving) return;
		setSaving(true);
		setFailure(null);
		try {
			await onAdd({ startDate, endDate: end, dailyMinutes: minutes });
			setStartDate("");
			setEndDate("");
			setHours("0");
		} catch (err) {
			setFailure(err instanceof Error ? err.message : "Couldn't add it.");
		} finally {
			setSaving(false);
		}
	}

	return (
		<form onSubmit={submit} className="flex flex-wrap items-end gap-2">
			<FormField id={`${id}-from`} label="From">
				{(field) => (
					<Input
						{...field}
						variant="compact"
						type="date"
						value={startDate}
						onChange={(e) => setStartDate(e.target.value)}
					/>
				)}
			</FormField>
			<FormField id={`${id}-to`} label="To">
				{(field) => (
					<Input
						{...field}
						variant="compact"
						type="date"
						min={startDate || undefined}
						value={endDate}
						onChange={(e) => setEndDate(e.target.value)}
					/>
				)}
			</FormField>
			<FormField id={`${id}-hours`} label="Hours a day (0 = away)">
				{(field) => (
					<Input
						{...field}
						variant="compact"
						type="text"
						inputMode="decimal"
						value={hours}
						onChange={(e) => setHours(e.target.value)}
						className="w-24"
					/>
				)}
			</FormField>
			<button
				type="submit"
				disabled={!startDate || problem !== null || saving}
				className={buttonSecondaryClass}
			>
				Add time off
			</button>
			{(problem ?? failure) && (
				<p role="alert" className="w-full text-sm text-error-500">
					{problem ?? failure}
				</p>
			)}
		</form>
	);
}
