import { useId, useState } from "react";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { saveEstimatePart } from "../../shared/workItemMutations";
import { EstimatePartRow, type RefusedPart } from "./EstimatePartRow";
import { formatEstimate, formatMinutes } from "./estimateTime";
import type { EstimatePerson, TrackerProject, WorkItem } from "./trackerTypes";
import { refusalOf, useItemEstimate } from "./useItemEstimate";

interface Props {
	workspaceId: number;
	item: WorkItem;
	/** The signed-in person, who may always change their own time. */
	userId: number | undefined;
	/** Called after an estimate was changed here. */
	onChanged: () => void;
}

/** The time a Task or Subtask takes, when its project estimates (#410). */
export function TaskEstimate({
	projects,
	...props
}: Props & { projects: readonly TrackerProject[] }) {
	const project = projects.find(({ id }) => id === props.item.projectId);
	return project?.timeEstimatesEnabled ? <ItemEstimate {...props} /> : null;
}

function ItemEstimate({ workspaceId, item, userId, onChanged }: Props) {
	const headingId = useId();
	const { loaded, reload, applyWritten } = useItemEstimate(workspaceId, item);
	/** Why a save was refused whose row is no longer here. */
	const [notice, setNotice] = useState<string | null>(null);
	if (!loaded || loaded.kind === "none") return null;

	const save = async (
		person: EstimatePerson,
		minutes: number | null,
		from: number | null,
	): Promise<RefusedPart | null> => {
		setNotice(null);
		try {
			applyWritten(
				await saveEstimatePart(workspaceId, item.key, person.id, {
					minutes,
					from,
				}),
			);
			onChanged();
			return null;
		} catch (err) {
			const refusal = refusalOf(err);
			if (!refusal)
				return {
					from,
					error:
						"Couldn't save the estimate. Check your connection and try again.",
				};
			const fresh = await reload();
			const now =
				fresh?.source === "assignees"
					? fresh.people.find(({ id }) => id === person.id)
					: undefined;
			if (fresh && !now) setNotice(refusal.message);
			if (refusal.code !== "estimate_changed" || !now)
				return { from, error: refusal.message };
			return {
				from: now.minutes,
				error:
					now.minutes === null
						? "Someone else cleared this estimate. Save again to set it."
						: `Someone else changed this estimate to ${formatMinutes(now.minutes)}. Save again to replace it.`,
			};
		}
	};

	return (
		<section
			data-no-card-lease
			aria-labelledby={headingId}
			className="mt-10 border-neutral-200 border-t pt-6"
		>
			<div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
				<h2
					id={headingId}
					className="font-medium text-neutral-500 text-xs uppercase tracking-[0.08em]"
				>
					Estimate
				</h2>
				{loaded.kind === "ready" && (
					<p className="font-semibold text-content text-sm tabular-nums">
						{formatEstimate(loaded.estimate)}
					</p>
				)}
			</div>
			{notice && (
				<p role="alert" className="mb-2 text-error-900 text-sm">
					{notice}
				</p>
			)}
			{loaded.kind === "failed" ? (
				<div className="flex flex-wrap items-center gap-3">
					<p role="alert" className="text-error-900 text-sm">
						Couldn't load the estimate.
					</p>
					<button
						type="button"
						className={buttonSecondaryClass}
						onClick={() => void reload()}
					>
						Try again
					</button>
				</div>
			) : loaded.estimate.source === "subtasks" ? (
				<p className="text-muted text-sm">Adds up its Subtasks.</p>
			) : loaded.estimate.people.length === 0 ? (
				<p className="text-muted text-sm">Assign someone to estimate this.</p>
			) : (
				<ul className="divide-y divide-line">
					{loaded.estimate.people.map((person) => (
						<EstimatePartRow
							key={person.id}
							person={person}
							canEdit={loaded.estimate.canManage || person.id === userId}
							onSave={(minutes, from) => save(person, minutes, from)}
						/>
					))}
				</ul>
			)}
		</section>
	);
}
