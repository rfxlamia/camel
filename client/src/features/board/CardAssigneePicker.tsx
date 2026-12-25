import { useMemo } from "react";
import { useTaskMetadataCatalogs } from "../../shared/TaskMetadataCatalogProvider";
import type { PickerOption } from "../../shared/TrackerPropertyPicker";
import { UserAvatar } from "../../shared/UserAvatar";
import { useAssignmentMarks } from "../workload";
import type { CardAssignee } from "./boardTypes";
import { CardOptionList } from "./CardOptionList";

interface Props {
	/** The card being assigned; marks who has no room for it. */
	cardId?: number;
	/** The card's saved assignees; kept selectable even if the catalog drops them. */
	assignees: CardAssignee[];
	draft: number[];
	onToggle: (userId: number) => void;
}

interface PickableMember {
	userId: number;
	username: string;
	displayName: string;
}

/**
 * Member list for the card's assignee popover. Mounted only while the
 * popover is open, so closed cards never subscribe to the catalogs.
 */
export function CardAssigneePicker({
	cardId,
	assignees,
	draft,
	onToggle,
}: Props) {
	const catalogs = useTaskMetadataCatalogs();
	const entry = catalogs.assignee;

	const members = useMemo<PickableMember[]>(() => {
		const listed: PickableMember[] =
			entry.status === "ready" ? [...entry.items] : [];
		const missing = assignees
			.filter((a) => !listed.some((m) => m.userId === a.id))
			.map((a) => ({
				userId: a.id,
				username: a.username,
				displayName: a.displayName,
			}));
		return [...missing, ...listed];
	}, [assignees, entry]);

	// Mounted only while open, so it asks only then.
	const marks = useAssignmentMarks({ cardId }, cardId !== undefined);

	const options = useMemo<PickerOption[]>(
		() =>
			members.map((m) => ({
				id: String(m.userId),
				label: m.displayName,
				hint: m.username ? `@${m.username}` : undefined,
				warning: marks.get(m.userId),
				icon: <UserAvatar userId={m.userId} name={m.displayName} size={20} />,
				selected: draft.includes(m.userId),
			})),
		[members, draft, marks],
	);

	// An empty catalog still lists the card's own assignees so they can be removed.
	const status =
		entry.status === "empty" && members.length > 0 ? "ready" : entry.status;

	return (
		<CardOptionList
			status={status}
			onRetry={() => catalogs.retry("assignee")}
			options={options}
			onChoose={(id) => onToggle(Number(id))}
			multiple
			searchLabel="Search members"
			listLabel="Workspace members"
			loadingText="Loading members…"
			failedText="Couldn't load members."
			emptyText="No members in this workspace yet."
		/>
	);
}
