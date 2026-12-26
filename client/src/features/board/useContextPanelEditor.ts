import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import type { PreparedImagePair } from "../../shared/imageAttachments";
import { useTicketIntakeChat } from "../../shared/useTicketIntakeChat";
import { useWorkspace } from "../../shared/WorkspaceContext";
import type { Card, WorkspaceMember } from "../../types";
import type { useBoard } from "./BoardContext";
import type { BoardContextValue } from "./boardContextDefinition";
import { draftFromCard, draftPatch, isDraftDirty } from "./contextPanelDraft";
import {
	assigneeIdsEqual,
	type FocusEntryButtonRenderer,
	labelIdsEqual,
} from "./contextPanelPrimitives";

export interface ContextPanelEditorInput {
	board: ReturnType<typeof useBoard>;
	card: Card;
	renderFocusEntryButton: FocusEntryButtonRenderer;
	saveCard: BoardContextValue["saveCard"];
}

export function useContextPanelEditor({
	board,
	card,
	renderFocusEntryButton,
	saveCard,
}: ContextPanelEditorInput) {
	const {
		setHasUnsavedCardEdits,
		activeWorkspaceId,
		ticketIntakeEnabled,
		focusModeEnabled,
	} = useWorkspace();
	const { ticketIntakeEvents, refresh, cancelScheduledRefresh } = board;
	const initial = draftFromCard(card);
	const [title, setTitle] = useState(initial.title);
	const [description, setDescription] = useState(initial.description);
	const [assigneeIds, setAssigneeIds] = useState<number[]>(initial.assigneeIds);
	const [dueDate, setDueDate] = useState<string | null>(initial.dueDate);
	const [startDate, setStartDate] = useState<string | null>(initial.startDate);
	const [priorityId, setPriorityId] = useState<number | null>(
		initial.priorityId,
	);
	const [labelIds, setLabelIds] = useState<number[]>(initial.labelIds);
	const [projectId, setProjectId] = useState<number | null>(initial.projectId);
	const [phaseId, setPhaseId] = useState<number | null>(initial.phaseId);
	const [members, setMembers] = useState<WorkspaceMember[]>([]);
	const baselineRef = useRef({ ...initial, version: card.version });
	const forceSyncRef = useRef(false);
	const savingRef = useRef(false);
	const [saving, setSaving] = useState(false);
	const [_syncNonce, setSyncNonce] = useState(0);
	const [placementResync, setPlacementResync] = useState(0);
	const ticketIntakeChat = useTicketIntakeChat({
		workspaceId: activeWorkspaceId,
		variant: "card",
		ticketIntakeEvents,
	});
	const { open: openTicketIntake } = ticketIntakeChat;

	const uploadAttachments = useCallback(
		async (pairs: PreparedImagePair[]) => {
			if (activeWorkspaceId === null) {
				throw new Error("Workspace not available");
			}
			const response = await api.uploadCardAttachments(
				activeWorkspaceId,
				card.id,
				pairs,
			);
			cancelScheduledRefresh();
			await refresh();
			return response;
		},
		[activeWorkspaceId, cancelScheduledRefresh, card.id, refresh],
	);

	const deleteAttachment = useCallback(
		async (attachmentId: number) => {
			if (activeWorkspaceId === null) {
				throw new Error("Workspace not available");
			}
			await api.deleteCardAttachment(activeWorkspaceId, card.id, attachmentId);
			cancelScheduledRefresh();
			await refresh();
		},
		[activeWorkspaceId, cancelScheduledRefresh, card.id, refresh],
	);

	useEffect(() => {
		if (activeWorkspaceId === null) return;
		let active = true;
		api
			.getWorkspaceMembers(activeWorkspaceId)
			.then(({ members }) => {
				if (active) setMembers(members);
			})
			.catch((err) => console.warn("assignee list fetch failed", err));
		return () => {
			active = false;
		};
	}, [activeWorkspaceId]);
	const cardAssigneeKey = card.assignees
		.map((a) => a.id)
		.sort((a, b) => a - b)
		.join(",");
	const cardTaxonomyKey = [
		card.priority?.id ?? "none",
		(card.labels ?? [])
			.map((l) => l.id)
			.sort((a, b) => a - b)
			.join(","),
		card.projectId ?? "none",
		card.phaseId ?? "none",
	].join("|");

	// biome-ignore lint/correctness/useExhaustiveDependencies: draft state is read to gate the sync, not to trigger it — see comment above.
	useEffect(() => {
		const dirty = isDraftDirty(
			{
				title,
				description,
				assigneeIds,
				dueDate,
				startDate,
				priorityId,
				labelIds,
				projectId,
				phaseId,
			},
			baselineRef.current,
		);
		if (dirty && !forceSyncRef.current) return;
		forceSyncRef.current = false;
		const next = draftFromCard(card);
		baselineRef.current = { ...next, version: card.version };
		if (title !== card.title) setTitle(card.title);
		if (description !== card.description) setDescription(card.description);
		if (!assigneeIdsEqual(assigneeIds, next.assigneeIds)) {
			setAssigneeIds(next.assigneeIds);
		}
		if (dueDate !== card.dueDate) setDueDate(card.dueDate);
		if (startDate !== next.startDate) setStartDate(next.startDate);
		if (priorityId !== next.priorityId) {
			setPriorityId(next.priorityId);
		}
		if (!labelIdsEqual(labelIds, next.labelIds)) {
			setLabelIds(next.labelIds);
		}
		if (projectId !== next.projectId) {
			setProjectId(next.projectId);
		}
		if (phaseId !== next.phaseId) setPhaseId(next.phaseId);
	}, [
		card.title,
		card.description,
		cardAssigneeKey,
		cardTaxonomyKey,
		card.dueDate,
		card.startDate,
		card.version,
	]);

	useEffect(() => {
		const dirty = isDraftDirty(
			{
				title,
				description,
				assigneeIds,
				dueDate,
				startDate,
				priorityId,
				labelIds,
				projectId,
				phaseId,
			},
			baselineRef.current,
		);
		setHasUnsavedCardEdits(dirty);
		return () => setHasUnsavedCardEdits(false);
	}, [
		title,
		description,
		assigneeIds,
		dueDate,
		startDate,
		priorityId,
		labelIds,
		projectId,
		phaseId,
		setHasUnsavedCardEdits,
	]);

	// The move dialog can end in another project than the draft's (#472).
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs once per such save, with the card of that render.
	useEffect(() => {
		if (placementResync === 0) return;
		const { projectId, phaseId } = draftFromCard(card);
		baselineRef.current = {
			...baselineRef.current,
			projectId,
			phaseId,
			version: card.version,
		};
		setProjectId(projectId);
		setPhaseId(phaseId);
	}, [placementResync]);

	const save = async () => {
		const trimmed = title.trim();
		// A save can wait for the member's answer (#478); do not ask twice.
		if (trimmed === "" || savingRef.current) return;
		savingRef.current = true;
		setSaving(true);
		const base = baselineRef.current;
		const current = {
			title,
			description,
			assigneeIds,
			dueDate,
			startDate,
			priorityId,
			labelIds,
			projectId,
			phaseId,
		};
		const changes = draftPatch(current, base);
		const result = await saveCard(card.id, {
			title: trimmed,
			description,
			version: base.version,
			...changes,
		}).finally(() => {
			savingRef.current = false;
			setSaving(false);
		});
		if (result === "saved") {
			baselineRef.current = {
				...baselineRef.current,
				...current,
				title: trimmed,
			};
			if (changes.projectId !== undefined) setPlacementResync((n) => n + 1);
			// Not when the member typed on during the save.
			setTitle((now) => (now === title ? trimmed : now));
		} else if (result === "conflict") {
			forceSyncRef.current = true;
			setSyncNonce((n) => n + 1);
		}
	};

	const assigneeOptions = [...members];
	for (const assignee of card.assignees) {
		if (!assigneeOptions.some((m) => m.userId === assignee.id)) {
			assigneeOptions.unshift({
				userId: assignee.id,
				username: assignee.username,
				displayName: assignee.displayName,
				role: "member",
			});
		}
	}

	const showTaskActions =
		focusModeEnabled || (activeWorkspaceId !== null && ticketIntakeEnabled);

	return {
		activeWorkspaceId,
		assigneeIds,
		assigneeOptions,
		card,
		deleteAttachment,
		description,
		dueDate,
		labelIds,
		openTicketIntake,
		phaseId,
		priorityId,
		projectId,
		renderFocusEntryButton,
		save,
		saving,
		setAssigneeIds,
		setDescription,
		setDueDate,
		setLabelIds,
		setPhaseId,
		setPriorityId,
		setProjectId,
		setStartDate,
		showTaskActions,
		startDate,
		ticketIntakeChat,
		ticketIntakeEnabled,
		title,
		setTitle,
		uploadAttachments,
	};
}
