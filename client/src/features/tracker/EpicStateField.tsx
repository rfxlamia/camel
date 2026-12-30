// #475, #633: the State of an Epic, and what completing it asks and shows.
import { useEffect, useRef, useState } from "react";
import { FormField, Select } from "../../shared/ui";
import { EpicCompletion } from "./EpicCompletion";
import { EPIC_STATES } from "./epicState";
import type { EpicState, TrackerEpic } from "./trackerTypes";
import type { useEpicDraft } from "./useEpicDraft";

type Draft = ReturnType<typeof useEpicDraft>;

/** `2027-01-05` as the reader's date, without a trip through UTC. */
function readableDate(value: string) {
	const [year, month, day] = value.split("-").map(Number);
	return new Date(year!, month! - 1, day).toLocaleDateString();
}

export function EpicStateField({
	id,
	epic,
	openTasks,
	draft,
}: {
	id: string;
	epic: TrackerEpic;
	/** Tasks of the Epic that are neither completed nor canceled. */
	openTasks: number;
	draft: Draft;
}) {
	const { values, reason, refusedDone, saving, error } = draft;
	const [completing, setCompleting] = useState(false);
	const selectRef = useRef<HTMLSelectElement>(null);
	const seenRefusals = useRef(refusedDone);

	// The server may want a reason the page did not expect, as Tasks open.
	useEffect(() => {
		if (refusedDone === seenRefusals.current) return;
		seenRefusals.current = refusedDone;
		setCompleting(true);
	}, [refusedDone]);
	useEffect(() => {
		if (epic.state === "done") setCompleting(false);
	}, [epic.state]);

	const choose = (state: EpicState) => {
		if (state === "done" && epic.state !== "done" && openTasks > 0) {
			setCompleting(true);
			return;
		}
		setCompleting(false);
		draft.setReason("");
		draft.edit("state", state);
		void draft.commit();
	};
	const cancel = () => {
		setCompleting(false);
		draft.setReason("");
		selectRef.current?.focus();
	};
	return (
		<>
			<FormField id={`${id}-state`} label="State">
				{(field) => (
					<Select
						{...field}
						ref={selectRef}
						aria-describedby={completing ? `${id}-completion` : undefined}
						value={values.state}
						onChange={(event) => choose(event.target.value as EpicState)}
						className="w-44"
					>
						{EPIC_STATES.map(({ value, label }) => (
							<option key={value} value={value}>
								{label}
							</option>
						))}
					</Select>
				)}
			</FormField>
			{completing && (
				<EpicCompletion
					id={id}
					openTasks={openTasks}
					reason={reason}
					saving={saving}
					error={error}
					onReason={draft.setReason}
					onConfirm={() => {
						draft.edit("state", "done");
						void draft.commit();
					}}
					onCancel={cancel}
				/>
			)}
			{epic.state === "done" && (epic.completedOn || epic.completionReason) && (
				<p className="text-muted text-sm">
					{epic.completedOn &&
						`Completed on ${readableDate(epic.completedOn)}.`}
					{epic.completionReason && ` Reason: ${epic.completionReason}`}
				</p>
			)}
		</>
	);
}
