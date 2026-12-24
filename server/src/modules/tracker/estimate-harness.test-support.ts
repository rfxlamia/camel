// Shared setup of the time estimate suites (#410), on top of the Subtask
// harness: people with a role, and a project that has estimates on.
import request from "supertest";
import { expect } from "vitest";
import {
	createSubtaskHarness,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

export type Person = { id: number; username: string; displayName: string };
export type Figures = { minutes: number | null; missing: number };
export type Estimate = Figures & {
	source: "assignees" | "subtasks";
	canManage: boolean;
	canAsk: boolean;
	sources: Record<"assignees" | "subtasks", Figures>;
	token: string;
	request: { dueDate: string | null; draft: number | null } | null;
	people: (Person & { minutes: number | null })[];
	subtasks: (Figures & { id: number; key: string; title: string })[];
};

export function createEstimateHarness(
	base: number,
	currentUser: Record<string, unknown>,
) {
	const h = createSubtaskHarness(base, currentUser);
	const person = (n: number, displayName: string): Person => ({
		id: base * 10 + n,
		username: `est${base}${n}`,
		displayName,
	});
	/** Plain members, a manager of the project, and a workspace Admin. */
	const budi = person(4, "Budi");
	const citra = person(5, "Citra");
	const maya = person(6, "Maya");
	const adi = person(7, "Adi");

	const e = {
		...h,
		budi,
		citra,
		maya,
		adi,
		// `h.reset` changes these two on its own object.
		get fx() {
			return h.fx;
		},
		get project() {
			return h.project;
		},
		as(user: Person): void {
			Object.assign(currentUser, user);
		},
		async reset(): Promise<void> {
			await h.reset();
			for (const user of [budi, citra, maya, adi]) {
				await q(
					`INSERT INTO users (id, username, display_name, password_hash)
					 VALUES ($1, $2, $3, 'hashed') ON CONFLICT (id) DO NOTHING`,
					[user.id, user.username, user.displayName],
				);
				await q(
					`INSERT INTO workspace_members (workspace_id, user_id, role)
					 VALUES ($1, $2, $3) ON CONFLICT (workspace_id, user_id)
					 DO UPDATE SET role = EXCLUDED.role`,
					[h.fx.workspaceId, user.id, user === adi ? "admin" : "member"],
				);
			}
			await q(
				`INSERT INTO tracker_project_managers (project_id, workspace_id, user_id)
				 VALUES ($1, $2, $3)`,
				[h.project, h.fx.workspaceId, maya.id],
			);
			await e.setEnabled(true);
			e.as(budi);
		},
		setEnabled: (on: boolean, project = h.project) =>
			q(
				"UPDATE tracker_projects SET time_estimates_enabled = $2 WHERE id = $1",
				[project, on],
			),
		assign: (item: { id: number }, ...people: Person[]) =>
			q(
				`INSERT INTO card_assignees (card_id, user_id)
				 SELECT $1, unnest($2::int[]) ON CONFLICT DO NOTHING`,
				[item.id, people.map(({ id }) => id)],
			),
		unassign: (item: { id: number }, user: Person) =>
			q("DELETE FROM card_assignees WHERE card_id = $1 AND user_id = $2", [
				item.id,
				user.id,
			]),
		setSource: (item: { id: number }, source: string) =>
			q("UPDATE cards SET time_source = $2 WHERE id = $1", [item.id, source]),
		put: (item: { key: string }, user: Person, body: object) =>
			request(h.app)
				.put(h.at(`/work-items/${item.key}/estimate/people/${user.id}`))
				.send(body),
		divide: (item: { key: string }, body: object) =>
			request(h.app)
				.post(h.at(`/work-items/${item.key}/estimate/divide`))
				.send(body),
		putSource: (item: { key: string }, body: object) =>
			request(h.app)
				.put(h.at(`/work-items/${item.key}/estimate/source`))
				.send(body),
		/** Saves a part as this person and expects success. */
		async part(
			item: Item,
			user: Person,
			minutes: number | null,
			from: number | null = null,
		): Promise<Estimate> {
			const before = { ...currentUser };
			e.as(user);
			const res = await e.put(item, user, { minutes, from });
			Object.assign(currentUser, before);
			expect(res.body).toMatchObject({ people: expect.any(Array) });
			expect(res.status).toBe(200);
			return res.body as Estimate;
		},
		async estimate(item: { key: string }): Promise<Estimate> {
			const res = await h.get(`/work-items/${item.key}/estimate`);
			expect(res.status).toBe(200);
			return res.body as Estimate;
		},
		parts: (item: { id: number }) =>
			q(
				`SELECT user_id, minutes FROM card_time_estimates
				 WHERE card_id = $1 ORDER BY user_id`,
				[item.id],
			),
	};
	return e;
}
