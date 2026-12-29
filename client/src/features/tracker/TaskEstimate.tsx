import { useEffect, useId, useRef, useState } from "react";
import { api } from "../../api";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { formatDateRange } from "../../shared/trackerUtils";
import { saveEstimatePart } from "../../shared/workItemMutations";
import { EstimateAnswerForm } from "./EstimateAnswerForm";
import { EstimateManage } from "./EstimateManage";
import { EstimatePartRow, type RefusedPart } from "./EstimatePartRow";
import { formatEstimate, formatMinutes } from "./estimateTime";
import type {
	EstimatePerson,
	ItemEstimate as ItemEstimateData,
	TrackerProject,
	WorkItem,
} from "./trackerTypes";
import { refusalOf, useItemEstimate } from "./useItemEstimate";

interface Props {
	workspaceId: number;
	item: WorkItem;
	/** The signed-in person, who may always change their own time. */
	userId: number | undefined;
	/** The estimate loads again when this changes. */
	revision: number;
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

function ItemEstimate({
	workspaceId,
	item,
	userId,
	revision,
	onChanged,
}: Props) {
	const headingId = useId();
	const { loaded, reload, applyWritten } = useItemEstimate(
		workspaceId,
		item,
		revision,
	);
	/** Why a save was refused whose fields may no longer be here. */
	const [notice, setNotice] = useState<string | null>(null);
	const headingRef = useRef<HTMLHeadingElement>(null);
	const visible = loaded && loaded.kind !== "none";
	useEffect(() => {
		if (visible && window.location.hash === "#estimate")
			headingRef.current?.focus();
	}, [visible]);
	const [closed, setClosed] = useState(0);
	// The control that was used may be gone with what it did.
	useEffect(() => {
		if (closed > 0 && document.activeElement === document.body)
			headingRef.current?.focus();
	}, [closed]);
	if (!visible) return null;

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

	// The estimate of an archived project (#564) can only be read.
	const readOnly = item.projectArchived === true;
	const request =
		loaded.kind === "ready" && !readOnly ? loaded.estimate.request : null;
	/** Runs one of the two answers to the request. */
	const answer = async (send: () => Promise<ItemEstimateData>) => {
		setNotice(null);
		try {
			applyWritten(await send());
			setClosed((count) => count + 1);
			return null;
		} catch (err) {
			const refusal = refusalOf(err);
			if (!refusal)
				return "Couldn't save the estimate. Check your connection and try again.";
			await reload();
			setNotice(refusal.message);
			setClosed((count) => count + 1);
			return false;
		}
	};

	return (
		<section
			aria-labelledby={headingId}
			className="mt-10 border-neutral-200 border-t pt-6"
		>
			<div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
				<h2
					id={headingId}
					ref={headingRef}
					tabIndex={-1}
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
			{loaded.kind === "ready" && request && userId !== undefined && (
				<div className="mb-3 rounded-lg border border-line px-3 py-2.5">
					<p className="mb-2 text-content text-sm">
						You were asked for your estimate
						{request.dueDate &&
							`, by ${formatDateRange(null, request.dueDate)}`}
						.
					</p>
					<EstimateAnswerForm
						key={item.id}
						itemKey={item.key}
						draft={request.draft}
						onSaveDraft={(minutes) =>
							answer(async () => ({
								...loaded.estimate,
								...(await api.saveEstimateDraft(
									workspaceId,
									item.key,
									minutes,
								)),
							}))
						}
						onSubmit={(minutes) =>
							answer(async () => {
								const saved = await saveEstimatePart(
									workspaceId,
									item.key,
									userId,
									{ minutes, from: null },
								);
								onChanged();
								return saved;
							})
						}
					/>
				</div>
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
							canEdit={
								!readOnly && (loaded.estimate.canManage || person.id === userId)
							}
							onSave={(minutes, from) => save(person, minutes, from)}
						/>
					))}
				</ul>
			)}
			{loaded.kind === "ready" && loaded.estimate.canManage && !readOnly && (
				<EstimateManage
					workspaceId={workspaceId}
					item={item}
					estimate={loaded.estimate}
					reload={reload}
					onSaved={(saved) => {
						setNotice(null);
						applyWritten(saved);
						onChanged();
					}}
					onImpossible={setNotice}
					onClosed={() => setClosed((count) => count + 1)}
				/>
			)}
		</section>
	);
}
