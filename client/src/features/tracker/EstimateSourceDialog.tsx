import { type FormEvent, useId } from "react";
import { ModalDialog } from "../../shared/ModalDialog";
import { EstimateDialogFooter } from "./EstimateDialogFooter";
import { formatEstimate } from "./estimateTime";
import type { ItemEstimate, TimeSource } from "./trackerTypes";
import { type PreviewProps, useEstimatePreview } from "./useEstimatePreview";

/** Who or what has no complete estimate in this source. */
function lacking(estimate: ItemEstimate, source: TimeSource): string | null {
	if (source === "assignees") {
		if (estimate.people.length === 0) return "Nobody is assigned.";
		const names = estimate.people
			.filter(({ minutes }) => minutes === null)
			.map(({ displayName }) => displayName);
		return names.length > 0 ? `Not estimated: ${names.join(", ")}` : null;
	}
	if (estimate.subtasks.length === 0) return "No Subtasks to count.";
	const titles = estimate.subtasks
		.filter(({ missing }) => missing > 0)
		.map(({ key, title }) => `${key} ${title}`);
	return titles.length > 0 ? `Not fully estimated: ${titles.join(", ")}` : null;
}

function Side({
	label,
	estimate,
	source,
}: {
	label: string;
	estimate: ItemEstimate;
	source: TimeSource;
}) {
	const lacks = lacking(estimate, source);
	return (
		<div className="py-3">
			<dt className="text-muted text-sm">
				{label}: {source === "assignees" ? "its assignees" : "its Subtasks"}
			</dt>
			<dd className="font-semibold text-sm tabular-nums">
				{formatEstimate(estimate.sources[source])}
			</dd>
			{lacks && (
				<dd className="mt-1 text-muted text-sm wrap-anywhere">{lacks}</dd>
			)}
		</div>
	);
}

/** Switches what a Task's estimate counts, after a preview (#410). */
export function EstimateSourceDialog({
	onSwitch,
	...props
}: PreviewProps & {
	onSwitch: (body: {
		source: TimeSource;
		token: string;
	}) => Promise<ItemEstimate>;
}) {
	const errorId = useId();
	const from = props.opened.source;
	const to = from === "assignees" ? "subtasks" : "assignees";
	const { estimate, error, saving, confirm } = useEstimatePreview(
		props,
		({ canManage, source }) => canManage && source === from,
	);

	const submit = (event: FormEvent) => {
		event.preventDefault();
		void confirm((token) => onSwitch({ source: to, token }));
	};

	return (
		<ModalDialog
			title={to === "subtasks" ? "Count Subtasks?" : "Count assignees?"}
			busy={saving}
			onClose={props.onClose}
		>
			<form onSubmit={submit}>
				<dl className="mt-2 divide-y divide-line">
					<Side label="Now" estimate={estimate} source={from} />
					<Side label="After" estimate={estimate} source={to} />
				</dl>
				<p className="text-muted text-sm">
					{from === "assignees"
						? "The assignees' own estimates are kept, and count again when you switch back."
						: "The Subtasks keep their estimates, and count again when you switch back."}
				</p>
				<EstimateDialogFooter
					errorId={errorId}
					error={error}
					saving={saving}
					confirmLabel="Switch"
					onClose={props.onClose}
				/>
			</form>
		</ModalDialog>
	);
}
