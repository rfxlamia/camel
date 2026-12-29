import { type FormEvent, useId, useRef, useState } from "react";
import {
	buttonGhostClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import {
	EstimateTimeFields,
	type TimeText,
	timeText,
} from "./EstimateTimeFields";
import { readTime } from "./estimateTime";

const touch = "any-pointer-coarse:min-h-11";

/** Why it was not saved, or false when that is already shown elsewhere. */
type Refused = string | false;

/** The answer to a request for an estimate: a draft first, or at once (#410). */
export function EstimateAnswerForm({
	itemKey,
	draft,
	onSaveDraft,
	onSubmit,
}: {
	itemKey: string;
	draft: number | null;
	/** Both resolve to null once saved. */
	onSaveDraft: (minutes: number | null) => Promise<Refused | null>;
	onSubmit: (minutes: number) => Promise<Refused | null>;
}) {
	const errorId = useId();
	/** What was typed since the last save; without it the draft shows. */
	const [typed, setTyped] = useState<TimeText | null>(null);
	const [error, setError] = useState<{ text: string; invalid: boolean }>();
	const [busy, setBusy] = useState<"draft" | "submit" | null>(null);
	const busyRef = useRef(false);
	const text = typed ?? timeText(draft);

	const run = async (
		action: "draft" | "submit",
		send: () => Promise<Refused | null>,
	) => {
		busyRef.current = true;
		setBusy(action);
		setError(undefined);
		const refused = await send();
		busyRef.current = false;
		setBusy(null);
		if (refused === null) setTyped(null);
		else if (refused) setError({ text: refused, invalid: false });
	};
	const read = () => {
		const time = readTime(text.hours, text.minutes);
		if ("minutes" in time) return time.minutes;
		setError({ text: time.error, invalid: true });
		return null;
	};

	const submit = (event: FormEvent) => {
		event.preventDefault();
		if (busyRef.current) return;
		const minutes = read();
		if (minutes !== null) void run("submit", () => onSubmit(minutes));
	};
	const saveDraft = () => {
		if (busyRef.current) return;
		const empty = `${text.hours}${text.minutes}`.trim() === "";
		const minutes = empty ? null : read();
		if (empty || minutes !== null)
			void run("draft", () => onSaveDraft(minutes));
	};

	return (
		<form
			onSubmit={submit}
			noValidate
			aria-label={`Your estimate for ${itemKey}`}
			className="flex flex-wrap items-end gap-2"
		>
			<EstimateTimeFields
				value={text}
				onChange={(next) => {
					if (busyRef.current) return;
					setTyped(next);
					setError(undefined);
				}}
				invalid={error?.invalid ?? false}
				errorId={error ? errorId : undefined}
			/>
			<button
				type="submit"
				aria-disabled={busy !== null}
				className={`${buttonSecondaryClass} ${touch}`}
			>
				{busy === "submit" ? "Submitting…" : "Submit"}
			</button>
			<button
				type="button"
				aria-disabled={busy !== null}
				onClick={saveDraft}
				className={`${buttonGhostClass} ${touch}`}
			>
				{busy === "draft" ? "Saving…" : "Save draft"}
			</button>
			<p className="w-full text-muted text-xs">
				{typed === null && draft !== null
					? "Draft saved. Only you see it until you submit."
					: "Only you see a draft."}
			</p>
			{error && (
				<p id={errorId} role="alert" className="w-full text-error-900 text-sm">
					{error.text}
				</p>
			)}
		</form>
	);
}
