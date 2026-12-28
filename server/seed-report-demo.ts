// From server/: ../node_modules/.bin/tsx seed-report-demo.ts
import assert from "node:assert/strict";
import { sql } from "kysely";
import { launch, scenarios, sizing, verify } from "./report-demo-scenarios.js";
import { config } from "./src/config.js";
import { applyBoardCardStatusChange } from "./src/core/board-card-status-change.js";
import { positionBetween } from "./src/core/position.js";
import { type DBTransaction, db } from "./src/db/kysely.js";
import { assertSeedAllowed } from "./src/db/seed-guard.js";
import { lockWorkspaceMutation } from "./src/lib/workspace-mutation-lock.js";
import { saveInTransaction } from "./src/modules/tracker/tracker-estimate-write.js";
import { workspacePrefix } from "./src/modules/tracker/tracker-item-create-queries.js";
import { createTrackerItem } from "./src/modules/tracker/tracker-item-create-write.js";
import { appointManager } from "./src/modules/tracker/tracker-project-managers.js";
import { recordProjectActivity } from "./src/modules/tracker/tracker-project-serialize.js";
import { endInTransaction } from "./src/modules/tracker/tracker-sprint-end.js";
import { startInTransaction } from "./src/modules/tracker/tracker-sprint-start.js";
import { insertSprint } from "./src/modules/tracker/tracker-sprint-store.js";
import { moveInTransaction } from "./src/modules/tracker/tracker-task-sprint-write.js";

const name = "Storefront launch · Reports demo";
const today = Date.now();
const date = (offset: number) =>
	new Date(today + offset * 86400000).toISOString().slice(0, 10);
const topics = [
	"checkout",
	"catalog",
	"pickup",
	"payment",
	"order tracking",
	"receipts",
	"discounts",
	"inventory",
	"returns",
	"delivery",
];
async function seed(trx: DBTransaction) {
	await sql`SET LOCAL TIME ZONE 'UTC'`.execute(trx);
	const matches = await trx
		.selectFrom("users as u")
		.innerJoin("workspace_members as m", "m.user_id", "u.id")
		.innerJoin("workspaces as w", "w.id", "m.workspace_id")
		.select([
			"u.id",
			"u.username",
			"u.display_name as displayName",
			"u.email",
			"u.email_verified as emailVerified",
			"w.id as workspaceId",
			"m.role",
		])
		.where("u.username", "=", "prdemo")
		.where("w.name", "=", "PR demo")
		.where("m.role", "=", "owner")
		.execute();
	assert.equal(matches.length, 1);
	const { workspaceId, role, ...profile } = matches[0];
	const user = { ...profile, needsUsername: false };
	const actor = { workspaceId, role, user };
	await lockWorkspaceMutation(trx, workspaceId);
	assert.equal(
		(
			await trx
				.selectFrom("workspace_members")
				.select("user_id")
				.where("workspace_id", "=", workspaceId)
				.execute()
		).length,
		1,
	);
	const ws = await trx
		.selectFrom("workspace_settings")
		.select("timezone")
		.where("workspace_id", "=", workspaceId)
		.executeTakeFirst();
	assert.equal(ws?.timezone ?? "UTC", "UTC");
	const projects = trx
		.selectFrom("tracker_projects")
		.where("workspace_id", "=", workspaceId);
	const existing = await projects
		.select("id")
		.where("name", "=", name)
		.executeTakeFirst();
	if (existing) return { workspaceId, projectId: existing.id };
	const { last } = await projects
		.select((eb) => eb.fn.max("position").as("last"))
		.executeTakeFirstOrThrow();
	const { id: projectId } = await trx
		.insertInto("tracker_projects")
		.values({
			workspace_id: workspaceId,
			name,
			position: positionBetween(last, null),
			default_view: "timeline",
			sprints_enabled: true,
			time_estimates_enabled: true,
			created_at: new Date(date(-40)),
		})
		.returning("id")
		.executeTakeFirstOrThrow();
	await appointManager(trx, workspaceId, projectId, user.id);
	await recordProjectActivity(
		trx,
		user,
		workspaceId,
		"tracker_project_created",
		{ payload: { projectId, name } },
	);
	const foundPrefix = await workspacePrefix(trx, workspaceId);
	assert(foundPrefix);
	const prefix = foundPrefix;
	const statuses = await trx
		.selectFrom("tracker_vocabularies")
		.select(["id", "slot"])
		.where("workspace_id", "=", workspaceId)
		.where("kind", "=", "status")
		.execute();
	// Flush deferred estimate snapshots at each workflow boundary inside this single transaction.
	await sql`SET CONSTRAINTS ALL IMMEDIATE`.execute(trx);
	for (const { title, offset, count, days } of scenarios) {
		const active = days === launch;
		const startDate = date(offset);
		const endDate = date(active ? 5 : offset + days.length - 1);
		const sprint = await insertSprint(trx, actor, projectId, {
			name: title,
			startDate,
			endDate: active ? endDate : date(0),
		});
		const open: number[] = [],
			done: number[] = [];
		let index = 0;
		async function add() {
			const taskTitle =
				["Review", "Test", "Approve", "Document"][
					Math.floor(index / topics.length)
				] +
				" " +
				topics[index++ % topics.length] +
				" flow";
			const created = await createTrackerItem(trx, {
				workspaceId,
				actor: user,
				title: taskTitle,
				description: title,
				body: { projectId, sprintId: sprint.id, assigneeIds: [user.id] },
				prefix,
				dates: { startDate: null, endDate: null },
			});
			assert(created.kind === "created", JSON.stringify(created));
			open.push(created.id);
			return created.id;
		}
		const card = (id: number) =>
			trx
				.selectFrom("cards")
				.select(["version", "key_number"])
				.where("id", "=", id)
				.where("project_id", "=", projectId)
				.executeTakeFirstOrThrow();
		async function estimate(id: number, from: number | null, minutes: number) {
			const row = await card(id);
			assert(row.key_number);
			const result = await saveInTransaction(trx, actor, {
				keyNumber: row.key_number,
				userId: user.id,
				minutes,
				from,
			});
			assert.equal(result.kind, "ok");
		}
		async function change(slot: string) {
			const id = (slot === "backlog" ? done : open).shift();
			assert(id);
			const status = statuses.find((s) => s.slot === slot);
			assert(status);
			const result = await applyBoardCardStatusChange(trx, {
				workspaceId,
				actor: user,
				cardId: id,
				targetStatusId: status.id,
				version: (await card(id)).version,
			});
			assert(result.kind === "ok", JSON.stringify(result));
			if (slot === "done") done.push(id);
			if (slot === "backlog") open.push(id);
		}
		// Only retime rows generated by the workflows for this new project.
		async function stamp(day: string, seconds: number) {
			const at = sql`${day}::date::timestamp AT TIME ZONE 'UTC' + ${seconds} * interval '1 second'`;
			await sql`UPDATE tracker_sprint_events SET created_at=${at} WHERE sprint_id=${sprint.id} AND created_at>=now()`.execute(
				trx,
			);
			await sql`UPDATE card_events SET created_at=${at} WHERE workspace_id=${workspaceId} AND created_at>=now() AND (card_id IN (SELECT id FROM cards WHERE project_id=${projectId}) OR payload->>'projectId'=${String(projectId)})`.execute(
				trx,
			);
			await sql`UPDATE cards SET created_at=least(created_at,${at}),updated_at=${at},
completed_at=CASE WHEN completed_at>=now() THEN ${at} ELSE completed_at END,
started_at=CASE WHEN started_at>=now() THEN ${at} ELSE started_at END,
done_at=CASE WHEN done_at>=now() THEN ${at} ELSE done_at END WHERE project_id=${projectId} AND (updated_at>=now() OR started_at>=now() OR done_at>=now())`.execute(
				trx,
			);
		}
		for (let n = 0; n < count; n++) {
			const id = await add();
			if (days === sizing) await estimate(id, null, 60);
		}
		await stamp(startDate, 1);
		const started = await startInTransaction(
			trx,
			actor,
			sprint.id,
			sprint.version,
		);
		assert(started.kind === "ok", JSON.stringify(started));
		await stamp(startDate, 2);
		for (const [
			i,
			[added, reopened, completed, removed, canceled, left],
		] of days.entries()) {
			for (let n = 0; n < added; n++) {
				const id = await add();
				if (days === sizing) await estimate(id, null, 90);
			}
			for (let n = 0; n < reopened; n++) await change("backlog");
			for (let n = 0; n < completed; n++) await change("done");
			for (let n = 0; n < removed; n++) {
				const id = open.shift();
				assert(id);
				const row = await card(id);
				assert(row.key_number);
				const result = await moveInTransaction(trx, {
					workspaceId,
					actor: user,
					keyNumber: row.key_number,
					version: row.version,
					sprintId: null,
					fromSprintId: sprint.id,
					beforeKeyNumber: undefined,
					afterKeyNumber: undefined,
				});
				assert(result.kind === "ok", JSON.stringify(result));
			}
			for (let n = 0; n < canceled; n++) await change("canceled");
			if (days === sizing && i === 1) await estimate(open[0], 60, 30);
			assert.equal(open.length, left);
			await stamp(date(offset + i), active && i === 4 ? 3 : 43200);
		}
		if (!active) {
			const ended = await endInTransaction(trx, actor, sprint.id, {
				version: started.sprint.version,
				moveTo: null,
				tasks: [],
			});
			assert(ended.kind === "ok", JSON.stringify(ended));
			await stamp(endDate, 64800);
		}
		const began = sql`${startDate}::date+interval '2 seconds'`;
		const endedAt = active ? null : sql`${endDate}::date+interval '18 hours'`;
		await sql`UPDATE tracker_sprints SET created_at=${startDate}::date,started_at=${began},
end_date=${endDate}::date,ended_at=${endedAt},updated_at=${endedAt ?? began}
WHERE id=${sprint.id}`.execute(trx);
	}
	return { projectId, workspaceId };
}
async function run() {
	assertSeedAllowed({
		NODE_ENV: config.NODE_ENV,
		DATABASE_URL: config.DATABASE_URL,
	});
	const { projectId, workspaceId } = await db.transaction().execute(seed);
	console.log("Project", projectId);
	await verify(projectId, workspaceId);
}
run().finally(() => db.destroy());
