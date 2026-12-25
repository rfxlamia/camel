import { useId, useState } from "react";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { Input } from "../../shared/ui";
import { formatHours, parseHours } from "./capacityHours";

interface Props {
	name: string;
	/** null = not configured. */
	minutes: number | null;
	canEdit: boolean;
	onSave: (minutes: number | null) => Promise<void>;
}

const asText = (minutes: number | null) =>
	minutes === null ? "" : formatHours(minutes).replace(" h", "");

/** One member's weekly hours: an input for Owners and Admins, else text. */
export function WeeklyHoursField({ name, minutes, canEdit, onSave }: Props) {
	const errorId = useId();
	const [text, setText] = useState(asText(minutes));
	const [saving, setSaving] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);
	// A newer stored value replaces the draft: saving the old one would undo it.
	const [seen, setSeen] = useState(minutes);
	if (seen !== minutes) {
		setSeen(minutes);
		setText(asText(minutes));
		setFailure(null);
	}

	if (!canEdit) {
		return (
			<p className="text-sm tabular-nums text-neutral-700">
				{minutes === null ? "Not set" : `${formatHours(minutes)} per week`}
			</p>
		);
	}

	const parsed = parseHours(text);
	const dirty = parsed.ok && parsed.minutes !== minutes;
	const error = parsed.ok ? failure : "Enter hours from 0 to 168.";

	async function save() {
		if (!parsed.ok || !dirty || saving) return;
		setSaving(true);
		setFailure(null);
		try {
			await onSave(parsed.minutes);
		} catch (err) {
			setFailure(
				err instanceof Error ? err.message : "Couldn't save the hours.",
			);
		} finally {
			setSaving(false);
		}
	}

	return (
		<form
			className="flex flex-wrap items-center gap-2"
			onSubmit={(e) => {
				e.preventDefault();
				void save();
			}}
		>
			<Input
				variant="compact"
				type="text"
				inputMode="decimal"
				placeholder="Not set"
				aria-label={`Weekly hours for ${name}`}
				aria-invalid={error !== null}
				aria-describedby={error ? errorId : undefined}
				value={text}
				onChange={(e) => {
					setText(e.target.value);
					setFailure(null);
				}}
				className="w-24"
			/>
			<span className="text-sm text-neutral-600">h per week</span>
			<button
				type="submit"
				aria-label={`Save hours for ${name}`}
				disabled={!dirty || saving}
				className={buttonSecondaryClass}
			>
				{saving ? "Saving..." : "Save"}
			</button>
			{error && (
				<p id={errorId} role="alert" className="w-full text-sm text-error-500">
					{error}
				</p>
			)}
		</form>
	);
}
