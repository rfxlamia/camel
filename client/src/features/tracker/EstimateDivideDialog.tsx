import { type FormEvent, useId, useRef, useState } from "react";
import { ModalDialog } from "../../shared/ModalDialog";
import { EstimateDialogFooter } from "./EstimateDialogFooter";
import { EstimateTimeFields, timeText } from "./EstimateTimeFields";
import {
	divideEqually,
	formatMinutes,
	MAX_MINUTES,
	readTime,
} from "./estimateTime";
import type { ItemEstimate } from "./trackerTypes";
import { type PreviewProps, useEstimatePreview } from "./useEstimatePreview";

const canDivide = ({ canManage, source, people }: ItemEstimate) =>
	canManage && source === "assignees" && people.length > 0;

/** Divides one time equally among the assignees, after a preview (#410). */
export function EstimateDivideDialog({
	onDivide,
	...props
}: PreviewProps & {
	onDivide: (body: { minutes: number; token: string }) => Promise<ItemEstimate>;
}) {
	const errorId = useId();
	const hoursRef = useRef<HTMLInputElement>(null);
	const preview = useEstimatePreview(props, canDivide);
	const { people, minutes: known } = preview.estimate;
	const [text, setText] = useState(() =>
		timeText(known !== null && known <= MAX_MINUTES ? known : null),
	);
	const [invalid, setInvalid] = useState(false);
	const time = readTime(text.hours, text.minutes);
	const parts =
		"minutes" in time ? divideEqually(time.minutes, people.length) : null;

	const submit = (event: FormEvent) => {
		event.preventDefault();
		if (preview.saving) return;
		setInvalid("error" in time);
		if ("error" in time) preview.setError(time.error);
		else
			void preview.confirm((token) =>
				onDivide({ minutes: time.minutes, token }),
			);
	};

	return (
		<ModalDialog
			title="Divide equally"
			busy={preview.saving}
			onClose={props.onClose}
			initialFocusRef={hoursRef}
		>
			<form onSubmit={submit} noValidate>
				<p className="mt-2 mb-3 text-muted text-sm">
					Enter the time for the whole task. It replaces everyone's estimate.
				</p>
				<div className="flex flex-wrap gap-2">
					<EstimateTimeFields
						value={text}
						onChange={(next) => {
							if (!preview.saving) setText(next);
						}}
						invalid={invalid && "error" in time}
						errorId={preview.error ? errorId : undefined}
						hoursRef={hoursRef}
					/>
				</div>
				{parts && (
					<ul
						aria-label="Preview"
						className="mt-4 divide-y divide-line border-line border-t text-sm tabular-nums"
					>
						{people.map(({ id, displayName, minutes }, i) => (
							<li key={id} className="flex items-baseline gap-3 py-2">
								<span className="min-w-0 flex-1 truncate">{displayName}</span>
								{minutes !== null && (
									<span className="text-muted">
										was {formatMinutes(minutes)}
									</span>
								)}
								<span className="font-semibold">{formatMinutes(parts[i])}</span>
							</li>
						))}
					</ul>
				)}
				<EstimateDialogFooter
					errorId={errorId}
					error={preview.error}
					saving={preview.saving}
					confirmLabel="Save"
					onClose={props.onClose}
				/>
			</form>
		</ModalDialog>
	);
}
