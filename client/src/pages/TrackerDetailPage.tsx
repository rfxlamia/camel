import { ArrowLeft } from "lucide-react";
import { type KeyboardEvent, useLayoutEffect, useRef } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { SubtaskCardSections, useBoard } from "../features/board";
import FocusEntryButton from "../features/focus";
import { StarButton } from "../features/starred";
import {
	ArchivedItemNotice,
	TaskBreakdown,
	TrackerChangelog,
	TrackerDependencies,
	TrackerDetailBoardInfo,
	TrackerDetailDraftBar,
	TrackerDetailHeader,
	TrackerDetailRail,
	useTrackerDetailData,
	useTrackerDetailEditing,
} from "../features/tracker";
import { linkClass } from "../shared/atomClasses";
import { useShowToast } from "../shared/ToastContext";
import {
	isCardEditingField,
	useCardEditingLease,
} from "../shared/useCardEditingLease";
import { useWorkspace } from "../shared/WorkspaceContext";

/** Grows a borderless textarea to fit its content, so no inner scrollbar shows. */
function autoGrow(el: HTMLTextAreaElement | null) {
	if (!el) return;
	el.style.height = "auto";
	el.style.height = `${el.scrollHeight}px`;
}

/** Keyed by task, so another task never inherits this one's draft or links. */
export default function TrackerDetailPage() {
	const { key } = useParams<{ key: string }>();
	return <TrackerDetail key={key} routeKey={key} />;
}

/** Parts of the page that save on their own, without editing this task. */
function outsideCardLease(target: EventTarget): boolean {
	return target instanceof Element && !!target.closest("[data-no-card-lease]");
}

function TrackerDetail({ routeKey }: { routeKey: string | undefined }) {
	const navigate = useNavigate();
	const { activeWorkspaceId, user } = useWorkspace();
	const {
		refreshTrackerList,
		subscribeTrackerEvents,
		subscribeCardEvents,
		connectionRevision,
	} = useBoard();
	const showToast = useShowToast();

	const data = useTrackerDetailData({
		workspaceId: activeWorkspaceId,
		routeKey,
		navigate,
		refreshTrackerList,
		subscribeTrackerEvents,
		subscribeCardEvents,
		connectionRevision,
	});
	const editing = useTrackerDetailEditing({
		workspaceId: activeWorkspaceId,
		showToast,
		refreshTrackerList,
		data,
	});
	const { item, draft } = data;
	const lease = useCardEditingLease(item?.source === "board" ? item.id : null);
	const saveDraft = () => {
		editing.handleSave();
		lease.end();
	};
	const discardDraft = () => {
		editing.discardDraft();
		lease.end();
	};

	const titleRef = useRef<HTMLTextAreaElement>(null);
	const descriptionRef = useRef<HTMLTextAreaElement>(null);
	const pageRef = useRef<HTMLDivElement>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: the draft text is the resize trigger, not a value the effect reads
	useLayoutEffect(() => autoGrow(titleRef.current), [draft.title]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: as above, for the description
	useLayoutEffect(() => autoGrow(descriptionRef.current), [draft.description]);

	const onDraftKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
		if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
			e.preventDefault();
			if (!item?.projectArchived) saveDraft();
		}
	};

	if (activeWorkspaceId === null || !routeKey) return null;

	if (data.loading && !item) {
		return (
			<p className="px-4 py-16 text-center text-neutral-500 text-sm md:px-6">
				Loading…
			</p>
		);
	}

	if (!item) {
		return (
			<div className="px-4 py-16 text-center md:px-6">
				<p className="text-neutral-600 text-sm">Tracker item not found.</p>
				<button
					type="button"
					onClick={() => navigate("/tracker")}
					className="mt-3 inline-flex items-center gap-1.5 font-medium text-primary-700 text-sm hover:text-primary-800"
				>
					<ArrowLeft size={14} aria-hidden />
					Back to tracker
				</button>
			</div>
		);
	}

	const archived = item.projectArchived === true;
	return (
		<div
			ref={pageRef}
			tabIndex={-1}
			className="min-h-full bg-white focus:outline-none"
		>
			<TrackerDetailHeader
				itemKey={item.key}
				onBack={() => navigate("/tracker")}
				actions={
					!archived && (
						<>
							{!item.parent && (
								<StarButton
									kind="task"
									targetId={item.id}
									label={`task ${item.title}`}
								/>
							)}
							<FocusEntryButton
								source={item.source}
								taskId={item.id}
								taskKey={item.key}
							/>
						</>
					)
				}
			/>
			{archived && (
				<ArchivedItemNotice
					workspaceId={activeWorkspaceId}
					project={data.archivedProject}
					onDone={async () => {
						await data.reloadAll();
						// The button that had focus is gone.
						pageRef.current?.focus();
					}}
				/>
			)}

			<div
				onFocusCapture={(event) => {
					if (
						isCardEditingField(event.target) &&
						!outsideCardLease(event.target)
					)
						lease.focus();
					else lease.blur();
				}}
				onInputCapture={(event) => {
					if (!outsideCardLease(event.target)) lease.begin();
				}}
				onBlurCapture={lease.blur}
				className="flex flex-col lg:flex-row lg:items-stretch"
			>
				<div className="min-w-0 flex-1">
					<div className="mx-auto max-w-2xl px-4 py-8 md:px-6">
						{item.parent && (
							<p className="mb-2 truncate text-muted text-sm">
								Subtask of{" "}
								<Link
									to={`/tracker/${encodeURIComponent(item.parent.key)}`}
									className={linkClass}
								>
									{item.parent.key} {item.parent.title}
								</Link>
							</p>
						)}
						<label htmlFor="tracker-title" className="sr-only">
							Title
						</label>
						<textarea
							id="tracker-title"
							ref={titleRef}
							value={draft.title}
							readOnly={archived}
							rows={1}
							onChange={(e) => data.setTitle(e.target.value)}
							onKeyDown={(e) => {
								if (e.key === "Enter" && !e.metaKey && !e.ctrlKey) {
									e.preventDefault();
									return;
								}
								onDraftKeyDown(e);
							}}
							placeholder="Item title"
							className="w-full resize-none overflow-hidden border-0 bg-transparent font-semibold text-[1.5625rem] text-neutral-900 leading-[1.25] tracking-tight placeholder:text-neutral-400 focus:outline-none"
						/>

						<label htmlFor="tracker-description" className="sr-only">
							Description
						</label>
						<textarea
							id="tracker-description"
							ref={descriptionRef}
							value={draft.description}
							readOnly={archived}
							rows={3}
							onChange={(e) => data.setDescription(e.target.value)}
							onKeyDown={onDraftKeyDown}
							placeholder={archived ? "No description" : "Add a description…"}
							className="mt-4 min-h-24 w-full resize-none overflow-hidden border-0 bg-transparent text-[0.9375rem] text-neutral-700 leading-relaxed placeholder:text-neutral-400 focus:outline-none"
						/>

						{editing.dirty && (
							<TrackerDetailDraftBar
								saveError={editing.saveError}
								saving={editing.saving}
								canSave={draft.title.trim() !== ""}
								onDiscard={discardDraft}
								onSave={archived ? undefined : saveDraft}
							/>
						)}

						{item.source === "board" && (
							<TrackerDetailBoardInfo
								item={item}
								onOpenBoard={() => navigate("/board")}
							/>
						)}

						<TaskBreakdown
							source={{
								workspaceId: activeWorkspaceId,
								subscribeTrackerEvents,
								subscribeCardEvents,
								connectionRevision,
							}}
							workspaceId={activeWorkspaceId}
							item={item}
							statuses={data.statuses}
							projects={data.projects}
							userId={user?.id}
							onChanged={() => void data.refreshChangelog(item.key)}
						/>

						{!item.parent && (
							<div data-no-card-lease>
								<TrackerDependencies
									workspaceId={activeWorkspaceId}
									item={item}
									subscribeTrackerEvents={subscribeTrackerEvents}
									subscribeCardEvents={subscribeCardEvents}
									onOpenItem={(key) => navigate(`/tracker/${key}`)}
									onChanged={() => void data.refreshChangelog(item.key)}
								/>
							</div>
						)}

						{/* A Task's own are in the card panel, which an archived one has not. */}
						{(item.parent || archived) && item.source === "board" && (
							<div data-no-card-lease>
								<SubtaskCardSections
									key={item.id}
									workspaceId={activeWorkspaceId}
									cardId={item.id}
								/>
							</div>
						)}

						<section className="mt-10 border-neutral-200 border-t pt-6">
							<h2 className="mb-4 font-medium text-xs text-neutral-500 uppercase tracking-[0.08em]">
								Activity
							</h2>
							<TrackerChangelog events={data.events} />
						</section>
					</div>
				</div>

				<TrackerDetailRail
					// Mounted again when archived, so that no open picker stays.
					key={archived ? "archived" : "live"}
					workspaceId={activeWorkspaceId}
					item={item}
					startDate={draft.startDate}
					endDate={draft.endDate}
					onStartDateChange={data.setStartDate}
					onEndDateChange={data.setEndDate}
					projects={data.projects}
					statuses={data.statuses}
					priorities={data.priorities}
					labels={data.labels}
					members={data.members}
					onChange={(patch) => {
						editing.changeProperty(patch);
						lease.end();
					}}
					onMoveToSprint={(sprintId, seenCompleted) => {
						editing.moveToSprint(sprintId, seenCompleted);
						lease.end();
					}}
				/>
			</div>
		</div>
	);
}
