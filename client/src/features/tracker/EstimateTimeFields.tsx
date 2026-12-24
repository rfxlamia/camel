import { type RefObject, useId } from "react";
import { FormField, Input } from "../../shared/ui";

export interface TimeText {
	hours: string;
	minutes: string;
}

export const timeText = (minutes: number | null): TimeText => ({
	hours: minutes === null ? "" : String(Math.floor(minutes / 60)),
	minutes: minutes === null ? "" : String(minutes % 60),
});

/** Hours and minutes as two short fields; `errorId` names what is wrong. */
export function EstimateTimeFields({
	value,
	onChange,
	invalid,
	errorId,
	hoursRef,
}: {
	value: TimeText;
	onChange: (value: TimeText) => void;
	invalid: boolean;
	errorId?: string;
	hoursRef?: RefObject<HTMLInputElement | null>;
}) {
	const id = useId();
	return (
		<>
			{(["hours", "minutes"] as const).map((unit) => (
				<FormField
					key={unit}
					id={`${id}-${unit}`}
					label={unit === "hours" ? "Hours" : "Minutes"}
					describedBy={errorId}
				>
					{(field) => (
						<Input
							{...field}
							ref={unit === "hours" ? hoursRef : undefined}
							aria-invalid={invalid || undefined}
							inputMode="numeric"
							autoComplete="off"
							value={value[unit]}
							onChange={(event) =>
								onChange({ ...value, [unit]: event.target.value })
							}
							className="w-24"
						/>
					)}
				</FormField>
			))}
		</>
	);
}
