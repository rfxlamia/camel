import { type Request, type Response, Router } from "express";
import { sql } from "kysely";
import { z } from "zod";
import { db } from "../../db/kysely.js";
import { recordActivity } from "../../lib/helpers.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { type GithubTokenResult, getGithubAccessToken } from "../auth/index.js";
import { checkCanEditSettings } from "../settings/index.js";
import {
	fetchGithubRepo,
	type GithubRepoResult,
} from "./github-repo-access.js";
import { SYNC_ROLES } from "./issue-connections.js";

export type GithubConnectionDeps = {
	getToken?: (userId: number) => Promise<GithubTokenResult>;
	fetchRepo?: (token: string, fullName: string) => Promise<GithubRepoResult>;
};

const connectBody = z.object({
	repo: z
		.string()
		.trim()
		.regex(
			/^[A-Za-z0-9-]{1,39}\/(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/,
			"repo must look like owner/repo",
		),
});

const REAUTH = {
	error:
		"Couldn't refresh your GitHub sign-in. Try again, or sign in with GitHub again.",
	code: "github_reauth_required",
};

async function readConnection(workspaceId: number) {
	const row = await db
		.selectFrom("github_repo_connections as c")
		.innerJoin("users as u", "u.id", "c.connected_by")
		.leftJoin("workspace_members as m", (join) =>
			join
				.onRef("m.workspace_id", "=", "c.workspace_id")
				.onRef("m.user_id", "=", "c.connected_by")
				.on("m.role", "in", SYNC_ROLES),
		)
		.select([
			"m.role",
			"c.repo_full_name",
			"c.created_at",
			"u.id as user_id",
			"u.display_name",
		])
		.where("c.workspace_id", "=", workspaceId)
		.executeTakeFirst();
	return row
		? {
				repoFullName: row.repo_full_name,
				connectedBy: { id: row.user_id, displayName: row.display_name },
				createdAt: row.created_at,
				// Issues sync only while the connecting user is still an admin.
				active: row.role != null,
			}
		: null;
}

function canEdit(req: Request, res: Response): boolean {
	const edit = checkCanEditSettings(req.workspace!.role);
	if (!edit.allowed) res.status(edit.status).json({ error: edit.error });
	return edit.allowed;
}

/** `/workspaces/:workspaceId/github`: the workspace's one connected repo. */
export function createGithubConnectionRouter(deps: GithubConnectionDeps = {}) {
	const getToken = deps.getToken ?? getGithubAccessToken;
	const fetchRepo = deps.fetchRepo ?? fetchGithubRepo;
	const router = Router({ mergeParams: true });
	router.use(requireWorkspaceMember);

	router.get("/", async (req, res) => {
		res.json({ connection: await readConnection(req.workspace!.workspaceId) });
	});

	router.put("/", async (req, res) => {
		if (!canEdit(req, res)) return;
		const body = parseWith(connectBody, req.body);
		if (!body.ok) return sendValidationError(res, body.body);
		const { workspaceId } = req.workspace!;
		const actor = req.user!;

		const token = await getToken(actor.id);
		if (!token.ok) {
			return res.status(409).json(
				token.reason === "reauth"
					? REAUTH
					: {
							error: "Link your GitHub account to Camel first.",
							code: "github_not_linked",
						},
			);
		}
		const repo = await fetchRepo(token.token, body.data.repo);
		if (!repo.ok) {
			if (repo.reason === "token_expired") return res.status(409).json(REAUTH);
			if (repo.reason === "rate_limited") {
				return res.status(503).json({
					error:
						"GitHub is limiting requests right now. Try again in a few minutes.",
					code: "github_rate_limited",
				});
			}
			if (repo.reason === "not_installed") {
				return res.status(422).json({
					error: `Install the Camel GitHub App on ${body.data.repo}, then connect again.`,
					code: "github_app_not_installed",
				});
			}
			return res.status(422).json({
				error:
					"Your GitHub account can't read this repository. Check the name and install the Camel GitHub App on it.",
				code: "github_repo_unreadable",
			});
		}

		await db.transaction().execute(async (trx) => {
			const previous = await trx
				.selectFrom("github_repo_connections")
				.select("repo_id")
				.where("workspace_id", "=", workspaceId)
				.forUpdate()
				.executeTakeFirst();
			const { id } = await trx
				.insertInto("github_repo_connections")
				.values({
					workspace_id: workspaceId,
					repo_id: String(repo.repoId),
					repo_full_name: repo.fullName,
					connected_by: actor.id,
				})
				.onConflict((oc) =>
					oc.column("workspace_id").doUpdateSet((eb) => ({
						repo_id: eb.ref("excluded.repo_id"),
						repo_full_name: eb.ref("excluded.repo_full_name"),
						connected_by: eb.ref("excluded.connected_by"),
						// Another repo starts over: its older issues get no cards.
						created_at: sql<Date>`case when github_repo_connections.repo_id = excluded.repo_id then github_repo_connections.created_at else now() end`,
					})),
				)
				.returning("id")
				.executeTakeFirstOrThrow();
			// Issue numbers are per repo: links of another repo mean nothing here.
			// No previous row: a racing PUT may have connected another repo and
			// linked issues meanwhile, so clear them too (a fresh row has none).
			if (!previous || previous.repo_id !== String(repo.repoId)) {
				await trx
					.deleteFrom("github_issue_cards")
					.where("connection_id", "=", id)
					.execute();
			}
			await recordActivity(trx, actor, workspaceId, "github_repo_connected", {
				payload: { repo: repo.fullName },
			});
		});
		res.json({ connection: await readConnection(workspaceId) });
	});

	router.delete("/", async (req, res) => {
		if (!canEdit(req, res)) return;
		const { workspaceId } = req.workspace!;
		await db.transaction().execute(async (trx) => {
			const removed = await trx
				.deleteFrom("github_repo_connections")
				.where("workspace_id", "=", workspaceId)
				.returning("repo_full_name")
				.executeTakeFirst();
			if (!removed) return;
			await recordActivity(
				trx,
				req.user!,
				workspaceId,
				"github_repo_disconnected",
				{ payload: { repo: removed.repo_full_name } },
			);
		});
		res.json({ connection: null });
	});

	return router;
}
