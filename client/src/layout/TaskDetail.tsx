import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router";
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
	TrackerDetailRail,
	useTrackerDetailData,
	useTrackerDetailEditing,
} from "../features/tracker";
import { buttonSecondaryClass, linkClass } from "../shared/atomClasses";
import { useShowToast } from "../shared/ToastContext";
import { taskPath, useOpenTask, useTaskLink } from "../shared/taskLink";
import {
	isCardEditingField,
	useCardEditingLease,
} from "../shared/useCardEditingLease";
import { useWorkspace } from "../shared/WorkspaceContext";
import { TaskDraftFields } from "./TaskDraftFields";
import { TaskLeaveGuard, useAskFirst, useTaskLeave } from "./TaskLeaveGuard";

/** Parts of the drawer that save on their own, without editing this task. */
function outsideCardLease(target: EventTarget): boolean {
	return target instanceof Element && !!target.closest("[data-no-card-lease]");
}

interface Props {
	taskKey: string;
	/** Beside the drawer's Close button. */
	actionsSlot: HTMLElement | null;
	/** These three must be stable. */
	onClose: () => void;
	/** The drawer stays after all. */
	onStay: () => void;
	onRenamed: (key: string) => void;
}

/**
 * What the task drawer shows. Key it by task, so another task never inherits
 * this one's draft or links.
 */
export default function TaskDetail({
	taskKey,
	actionsSlot,
	onClose,
	onStay,
	onRenamed,
}: Props) {
	const navigate = useNavigate();
	const taskLink = useTaskLink();
	const openTask = useOpenTask();
	const { guard, onGone, followRename } = useTaskLeave(onClose, onRenamed);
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
		routeKey: taskKey,
		onGone,
		onRenamed: followRename,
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
	const lease = useCardEditingLease(item?.columnId != null ? item.id : null);
	const saveDraft = () => {
		editing.handleSave();
		lease.end();
	};
	const discardDraft = () => {
		editing.discardDraft();
		lease.end();
	};

	const [estimateTarget, setEstimateTarget] = useState<HTMLDivElement | null>(
		null,
	);
	const [commentDraft, setCommentDraft] = useState(false);
	const hasDraft = editing.dirty || commentDraft;
	const { ask, onLeave, question } = useAskFirst(hasDraft, guard.bypassRef);
	const pageRef = useRef<HTMLDivElement>(null);

	if (activeWorkspaceId === null) return null;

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
				<p className="text-neutral-600 text-sm">Task not found.</p>
				<button
					type="button"
					onClick={onClose}
					className={`${buttonSecondaryClass} mt-3`}
				>
					Close
				</button>
			</div>
		);
	}

	const archived = item.projectArchived === true;
	const links = !item.parent && (
		<TrackerDependencies
			workspaceId={activeWorkspaceId}
			item={item}
			subscribeTrackerEvents={subscribeTrackerEvents}
			subscribeCardEvents={subscribeCardEvents}
			onOpenItem={(key) => openTask(taskPath(key))}
			onChanged={() => void data.refreshChangelog(item.key)}
		/>
	);
	return (
		<div ref={pageRef} tabIndex={-1} className="-mx-4 focus:outline-none">
			{hasDraft && <TaskLeaveGuard {...guard} onStay={onStay} />}
			{question}
			{actionsSlot &&
				!archived &&
				createPortal(
					<>
						{!item.parent && (
							<StarButton
								kind="task"
								targetId={item.id}
								label={`task ${item.title}`}
							/>
						)}
						<FocusEntryButton
							source={item.columnId != null ? "board" : "tracker"}
							taskId={item.id}
							taskKey={item.key}
							beforeStart={ask}
							onLeave={onLeave}
						/>
					</>,
					actionsSlot,
				)}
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
				data-task-detail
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
				className="flex flex-col md:flex-row md:items-stretch"
			>
				<div className="min-w-0 flex-1">
					<div className="mx-auto max-w-2xl px-4 py-8 md:px-6">
						{item.parent && (
							<p className="mb-2 truncate text-muted text-sm">
								Subtask of{" "}
								<Link
									{...taskLink(taskPath(item.parent.key))}
									className={linkClass}
								>
									{item.parent.key} {item.parent.title}
								</Link>
							</p>
						)}
						<TaskDraftFields
							title={draft.title}
							description={draft.description}
							readOnly={archived}
							onTitleChange={data.setTitle}
							onDescriptionChange={data.setDescription}
							onSave={saveDraft}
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

						<TaskBreakdown
							estimateTarget={estimateTarget}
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

						<div data-no-card-lease>
							{item.columnId != null ? (
								<SubtaskCardSections
									key={item.id}
									workspaceId={activeWorkspaceId}
									cardId={item.id}
									onCommentDraft={setCommentDraft}
								>
									{links}
								</SubtaskCardSections>
							) : (
								links
							)}
						</div>
						<details className="mt-6 border-t border-line pt-4">
							<summary className="mb-3 cursor-pointer py-1 font-semibold text-xs text-muted uppercase tracking-[0.08em] hover:text-content">
								Activity
							</summary>
							<TrackerChangelog events={data.events} />
						</details>
					</div>
				</div>

				<TrackerDetailRail
					estimateRef={setEstimateTarget}
					board={
						item.columnId != null && (
							<TrackerDetailBoardInfo
								item={item}
								onOpenBoard={() =>
									navigate(item.parent ? "/board" : `/board/card/${item.id}`)
								}
							/>
						)
					}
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
