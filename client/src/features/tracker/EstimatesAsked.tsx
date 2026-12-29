import { type RefObject, useEffect, useId, useRef } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { useShowToast } from "../../shared/ToastContext";
import { taskPath, useTaskLink } from "../../shared/taskLink";
import { formatDateRange } from "../../shared/trackerUtils";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { saveEstimatePart } from "../../shared/workItemMutations";
import { EstimateAnswerForm } from "./EstimateAnswerForm";
import { focusPage } from "./focusPage";
import type { EstimateRequest } from "./trackerEstimateApi";
import type { TrackerProject, WorkItem } from "./trackerTypes";
import { useEstimateRequests } from "./useEstimateRequests";
import { refusalOf } from "./useItemEstimate";

const FAILED =
	"Couldn't save the estimate. Check your connection and try again.";

interface Props {
	workspaceId: number;
	project: TrackerProject;
	items: readonly WorkItem[];
	/** Loads the project and its Tasks again. */
	onReload: () => Promise<unknown>;
}

function describe({ task, askedBy, dueDate }: EstimateRequest): string {
	return [
		task && `Subtask of ${task.key} ${task.title}`,
		askedBy && `Asked by ${askedBy}`,
		dueDate && `By ${formatDateRange(null, dueDate)}`,
	]
		.filter(Boolean)
		.join(" · ");
}

/** What the signed-in person is asked to estimate here; nothing without any. */
export function EstimatesAsked(props: Props) {
	const { workspaceId, project, items } = props;
	const asked = useEstimateRequests(workspaceId, project, items);
	const { requests } = asked;
	const headingRef = useRef<HTMLHeadingElement>(null);
	/** A form was submitted, and goes with its focus. */
	const submitted = useRef(false);
	// biome-ignore lint/correctness/useExhaustiveDependencies: only when the list changed
	useEffect(() => {
		if (!submitted.current) return;
		submitted.current = false;
		if (document.activeElement !== document.body) return;
		if (headingRef.current) headingRef.current.focus();
		else focusPage();
	}, [requests]);

	if (requests.length === 0) return null;
	return (
		<Requests
			{...props}
			{...asked}
			headingRef={headingRef}
			onSubmitted={() => {
				submitted.current = true;
			}}
		/>
	);
}

function Requests({
	workspaceId,
	requests,
	reload,
	change,
	onReload,
	headingRef,
	onSubmitted,
}: Props &
	ReturnType<typeof useEstimateRequests> & {
		headingRef: RefObject<HTMLHeadingElement | null>;
		onSubmitted: () => void;
	}) {
	const showToast = useShowToast();
	const taskLink = useTaskLink();
	const { user } = useWorkspace();
	const headingId = useId();

	/** The request may be gone, and its form with it, so a toast tells. */
	const refuse = (error: unknown) => {
		const refusal = refusalOf(error);
		if (!refusal) return FAILED;
		showToast(refusal.message, "error");
		void reload();
		return false;
	};
	const saveDraft = async (
		{ id, key }: EstimateRequest,
		draft: number | null,
	) => {
		try {
			const saved = await api.saveEstimateDraft(workspaceId, key, draft);
			change((now) =>
				now.map((row) => (row.id === id ? { ...row, ...saved.request } : row)),
			);
			return null;
		} catch (error) {
			return refuse(error);
		}
	};
	const submit = async ({ id, key }: EstimateRequest, minutes: number) => {
		try {
			await saveEstimatePart(workspaceId, key, user.id, {
				minutes,
				from: null,
			});
			onSubmitted();
			change((now) => now.filter((row) => row.id !== id));
			showToast(`Estimate for ${key} submitted.`, "success");
			void onReload();
			return null;
		} catch (error) {
			return refuse(error);
		}
	};

	return (
		<section
			aria-labelledby={headingId}
			className="mb-5 rounded-lg border border-line bg-surface px-3 py-2.5 shadow-sm md:px-4"
		>
			<h2
				id={headingId}
				ref={headingRef}
				tabIndex={-1}
				className="w-fit rounded-sm font-bold text-content text-md focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
			>
				Estimates asked of you
			</h2>
			<ul className="mt-1 divide-y divide-line">
				{requests.map((asked) => (
					<li
						key={asked.id}
						className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-3"
					>
						<div className="min-w-48 flex-1">
							<Link
								{...taskLink(taskPath(asked.key))}
								className="rounded-sm text-content text-sm wrap-anywhere hover:underline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
							>
								<span className="mr-2 text-muted text-xs tabular-nums">
									{asked.key}
								</span>
								{asked.title}
							</Link>
							<p className="mt-0.5 text-muted text-xs wrap-anywhere">
								{describe(asked)}
							</p>
						</div>
						<EstimateAnswerForm
							itemKey={asked.key}
							draft={asked.draft}
							onSaveDraft={(minutes) => saveDraft(asked, minutes)}
							onSubmit={(minutes) => submit(asked, minutes)}
						/>
					</li>
				))}
			</ul>
		</section>
	);
}
