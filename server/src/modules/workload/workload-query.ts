import { sql } from "kysely";
import type { DBExecutor } from "../../db/kysely.js";
import { notArchived } from "../../lib/archived-projects.js";
import { selectWorkItemRows } from "../../lib/work-item-response.js";
import { statusGroupExpression } from "../my-work/index.js";

/** Open items for one member inside one project (null = no live project). */
export interface WorkloadProjectBucket {
	projectId: number | null;
	name: string | null;
	open: number;
	inProgress: number;
}

export interface WorkloadMember {
	userId: number;
	displayName: string;
	open: number;
	inProgress: number;
	projects: WorkloadProjectBucket[];
}

export interface WorkspaceWorkload {
	members: WorkloadMember[];
	/** Open items with no assignee who is still a member. */
	unassigned: number;
}

interface MemberRow {
	user_id: number;
	display_name: string;
}

interface BucketRow {
	user_id: number;
	project_id: number | null;
	project_name: string | null;
	open: string | number;
	in_progress: string | number;
}

function toCount(value: string | number): number {
	const count = Number(value);
	if (!Number.isSafeInteger(count) || count < 0)
		throw new Error("Invalid workload count");
	return count;
}

function compareBuckets(a: WorkloadProjectBucket, b: WorkloadProjectBucket) {
	// The no-project bucket always sorts last.
	if (a.projectId === null) return b.projectId === null ? 0 : 1;
	if (b.projectId === null) return -1;
	return (
		(a.name ?? "").localeCompare(b.name ?? "") || a.projectId - b.projectId
	);
}

function compareMembers(a: WorkloadMember, b: WorkloadMember) {
	return (
		b.open - a.open ||
		a.displayName.localeCompare(b.displayName) ||
		a.userId - b.userId
	);
}

/** Pure assembly of member rows and per-(member, project) counts. */
export function assembleWorkload(
	members: MemberRow[],
	buckets: BucketRow[],
): Pick<WorkspaceWorkload, "members"> {
	const byUser = new Map<number, WorkloadMember>(
		members.map((m) => [
			m.user_id,
			{
				userId: m.user_id,
				displayName: m.display_name,
				open: 0,
				inProgress: 0,
				projects: [],
			},
		]),
	);
	for (const row of buckets) {
		const member = byUser.get(row.user_id);
		if (!member) continue;
		const bucket: WorkloadProjectBucket = {
			projectId: row.project_id,
			name: row.project_name,
			open: toCount(row.open),
			inProgress: toCount(row.in_progress),
		};
		member.projects.push(bucket);
		member.open += bucket.open;
		member.inProgress += bucket.inProgress;
	}
	const result = [...byUser.values()];
	for (const member of result) member.projects.sort(compareBuckets);
	result.sort(compareMembers);
	return { members: result };
}

function listMembers(executor: DBExecutor, workspaceId: number) {
	return executor
		.selectFrom("workspace_members as wm")
		.innerJoin("users as u", "u.id", "wm.user_id")
		.select(["u.id as user_id", "u.display_name"])
		.where("wm.workspace_id", "=", workspaceId)
		.execute();
}

/** Board cards are due on due_date, Tracker items on end_date (My Work's rule). */
export const dueDate = sql<
	string | null
>`(CASE WHEN c.column_id IS NULL THEN c.end_date ELSE c.due_date END)::text`;

/**
 * Open, keyed, live Tasks and Subtasks in the workspace. "Open" is My Work's
 * active rule, so Board and Tracker items share one definition of done. Select
 * list empty.
 */
export function openWorkRows(executor: DBExecutor, workspaceId: number) {
	return selectWorkItemRows(executor)
		.clearSelect()
		.where("c.deleted_at", "is", null)
		.where("c.workspace_id", "=", workspaceId)
		.where("c.key_number", "is not", null)
		.where(notArchived)
		.where(sql<boolean>`${statusGroupExpression()} NOT IN (2, 3)`);
}

/** The open Tasks: Subtasks never count (#476). */
export function openRows(executor: DBExecutor, workspaceId: number) {
	return openWorkRows(executor, workspaceId).where("c.item_type", "=", "task");
}

/**
 * Open items joined to each assignee who is still a member, plus the item's
 * live project (`tp`). Select list starts empty.
 */
export function openAssignedRows(executor: DBExecutor, workspaceId: number) {
	return openRows(executor, workspaceId)
		.innerJoin("card_assignees as ca", "ca.card_id", "c.id")
		.innerJoin("workspace_members as wm", (join) =>
			join
				.onRef("wm.user_id", "=", "ca.user_id")
				.onRef("wm.workspace_id", "=", "c.workspace_id"),
		)
		.leftJoin("tracker_projects as tp", (join) =>
			join.onRef("tp.id", "=", "c.project_id").on("tp.deleted_at", "is", null),
		);
}

/**
 * Open items with no assignee who is still a member. Items assigned only to
 * people who left appear in no member row, so they are counted here instead.
 */
async function countUnassigned(
	executor: DBExecutor,
	workspaceId: number,
): Promise<number> {
	const row = await openRows(executor, workspaceId)
		.where((eb) =>
			eb.not(
				eb.exists(
					eb
						.selectFrom("card_assignees as ua")
						.innerJoin("workspace_members as uwm", (join) =>
							join
								.onRef("uwm.user_id", "=", "ua.user_id")
								.onRef("uwm.workspace_id", "=", "c.workspace_id"),
						)
						.select("ua.card_id")
						.whereRef("ua.card_id", "=", "c.id"),
				),
			),
		)
		.select(sql<string>`count(DISTINCT c.id)`.as("unassigned"))
		.executeTakeFirstOrThrow();
	return toCount(row.unassigned);
}

/** Open item counts per (assignee, live project). */
function listBuckets(executor: DBExecutor, workspaceId: number) {
	const group = statusGroupExpression();
	return openAssignedRows(executor, workspaceId)
		.select([
			"ca.user_id",
			"tp.id as project_id",
			"tp.name as project_name",
			sql<string>`count(DISTINCT c.id)`.as("open"),
			sql<string>`count(DISTINCT c.id) FILTER (WHERE ${group} = 1)`.as(
				"in_progress",
			),
		])
		.groupBy(["ca.user_id", "tp.id", "tp.name"])
		.execute();
}

export async function getWorkspaceWorkload(
	executor: DBExecutor,
	workspaceId: number,
): Promise<WorkspaceWorkload> {
	const [members, buckets, unassigned] = await Promise.all([
		listMembers(executor, workspaceId),
		listBuckets(executor, workspaceId),
		countUnassigned(executor, workspaceId),
	]);
	return { ...assembleWorkload(members, buckets), unassigned };
}
