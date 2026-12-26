import { Router } from "express";
import { requireAuth } from "./auth.js";
import { config } from "./config.js";
import { myWorkObservability } from "./core/my-work-observability.js";
import { workItemsRouter } from "./lib/work-items.js";
import { requireEmailVerified } from "./middleware/email-gate.js";
import { activityRouter } from "./modules/activity/index.js";
import { aiAccess, createAvatarRouter, tokens } from "./modules/auth/index.js";
import {
	boardRouter,
	cardAttachmentsRouter,
	cardsRouter,
	columnsRouter,
	metricsRouter,
} from "./modules/board/index.js";
import { checklistRouter } from "./modules/checklist/index.js";
import { commentsRouter } from "./modules/comments/index.js";
import {
	focusConfigRouter,
	focusSessionRouter,
} from "./modules/focus/index.js";
import { createGithubConnectionRouter } from "./modules/github/index.js";
import { messagesRouter } from "./modules/messages/index.js";
import {
	createMyWorkPreAuthObservabilityMiddleware,
	myWorkRouter,
} from "./modules/my-work/index.js";
import { notificationsRouter } from "./modules/notifications/index.js";
import { searchRouter } from "./modules/search/index.js";
import { settingsRouter } from "./modules/settings/index.js";
import { starredRouter } from "./modules/starred/index.js";
import {
	trackerBaselinesRouter,
	trackerConvertRouter,
	trackerDeleteRouter,
	trackerDependenciesRouter,
	trackerEpicsRouter,
	trackerEstimatesRouter,
	trackerItemsRouter,
	trackerMilestonesRouter,
	trackerPhasesRouter,
	trackerProjectRestoreRouter,
	trackerProjectsRouter,
	trackerRestoreRouter,
	trackerSprintsRouter,
	trackerSubtasksRouter,
	trackerTrashRouter,
	trackerVocabulariesRouter,
} from "./modules/tracker/index.js";
import {
	inviteLinkJoinRouter,
	inviteLinksRouter,
	invitesRouter,
	membersRouter,
	workspacesRouter,
} from "./modules/workspaces/index.js";
import { presenceRouter } from "./realtime/presence-router.js";

// Re-export helpers for backward compatibility
export {
	type AuthCheck,
	checkActorCanChangeRole,
	checkActorCanManage,
	checkCanRemoveUser,
	createScopedBoardService,
	createWorkspaceAccessService,
	getHumanColumns,
	type HumanColumn,
	type ScopedBoardDeps,
	serializeWorkspaceList,
	type WorkspaceAccessDeps,
} from "./lib/helpers.js";

import { createScopedBoardService } from "./lib/helpers.js";
import { workloadRouter } from "./modules/workload/index.js";

export const ai = Router({ mergeParams: true });
ai.use(
	aiAccess,
	boardRouter,
	cardsRouter,
	commentsRouter,
	checklistRouter,
	membersRouter,
);
ai.use((_req, res) => {
	res.sendStatus(404);
});

export const api = Router();

api.use(
	"/my-work",
	createMyWorkPreAuthObservabilityMiddleware(myWorkObservability),
);
api.use(requireAuth);

if (config.EMAIL_GATE_ENABLED === "true") {
	api.use(requireEmailVerified);
}

api.use("/workspaces/:workspaceId/ai-tokens", tokens);
api.use("/avatars", createAvatarRouter());
api.use(focusConfigRouter);
api.use("/my-work", myWorkRouter);

api.use("/workspaces/:workspaceId/settings", settingsRouter);
api.use("/workspaces/:workspaceId/github", createGithubConnectionRouter());
api.use("/invite-links", inviteLinkJoinRouter);
api.use("/workspaces", workspacesRouter);
api.use("/workspaces/:workspaceId", activityRouter);
api.use("/workspaces/:workspaceId", starredRouter);
api.use("/workspaces/:workspaceId", searchRouter);
api.use("/workspaces/:workspaceId", boardRouter);
api.use("/workspaces/:workspaceId", cardsRouter);
api.use("/workspaces/:workspaceId", cardAttachmentsRouter);
api.use("/workspaces/:workspaceId", commentsRouter);
api.use("/workspaces/:workspaceId", messagesRouter);
api.use("/workspaces/:workspaceId", checklistRouter);
api.use("/workspaces/:workspaceId", columnsRouter);
api.use("/workspaces/:workspaceId", invitesRouter);
api.use("/workspaces/:workspaceId", inviteLinksRouter);
api.use("/workspaces/:workspaceId", membersRouter);
api.use("/workspaces/:workspaceId", metricsRouter);
api.use("/workspaces/:workspaceId", presenceRouter);
api.use("/workspaces/:workspaceId", workItemsRouter);
// Legacy /tracker/items paths are registered on trackerItemsRouter; workItemsRouter
// also mounts it after rewriting /work-items/* URLs.
api.use("/workspaces/:workspaceId", trackerItemsRouter);
api.use("/workspaces/:workspaceId", trackerProjectsRouter);
api.use("/workspaces/:workspaceId", trackerPhasesRouter);
api.use("/workspaces/:workspaceId", trackerMilestonesRouter);
api.use("/workspaces/:workspaceId", trackerDependenciesRouter);
api.use("/workspaces/:workspaceId", trackerBaselinesRouter);
api.use("/workspaces/:workspaceId", trackerEpicsRouter);
api.use("/workspaces/:workspaceId", trackerSprintsRouter);
api.use("/workspaces/:workspaceId", trackerSubtasksRouter);
api.use("/workspaces/:workspaceId", trackerConvertRouter);
api.use("/workspaces/:workspaceId", trackerDeleteRouter);
api.use("/workspaces/:workspaceId", trackerTrashRouter);
api.use("/workspaces/:workspaceId", trackerProjectRestoreRouter);
api.use("/workspaces/:workspaceId", trackerRestoreRouter);
api.use("/workspaces/:workspaceId", trackerEstimatesRouter);
api.use("/workspaces/:workspaceId", trackerVocabulariesRouter);
api.use("/workspaces/:workspaceId", focusSessionRouter);
api.use("/workspaces/:workspaceId", workloadRouter);
api.use("/workspaces/:workspaceId/notifications", notificationsRouter);

// ---- Integration test helpers (in-memory, no DB) ------------------------------

const LEGACY_WORKSPACE_API_ROUTES = [
	{ method: "GET", path: "/board" },
	{ method: "POST", path: "/cards" },
	{ method: "GET", path: "/settings" },
	{ method: "GET", path: "/events/stream" },
	{ method: "GET", path: "/presence" },
] as const;

type RouteLayer = {
	route?: { path: string; methods: Record<string, boolean> };
};

function listTopLevelApiRoutes(router: Router): Set<string> {
	const keys = new Set<string>();
	// SAFETY: Express exposes its internal stack at runtime; RouteLayer captures the inspected shape.
	for (const layer of (router as Router & { stack: RouteLayer[] }).stack ??
		[]) {
		if (!layer.route) continue;
		for (const [method, enabled] of Object.entries(layer.route.methods)) {
			if (enabled && method !== "_all") {
				keys.add(`${method.toUpperCase()} ${layer.route.path}`);
			}
		}
	}
	return keys;
}

/**
 * Documents legacy global routes and verifies they are not mounted on the API router.
 * Uses router stack inspection — does not issue real HTTP requests.
 */
export function legacyWorkspaceRouteMatrix() {
	const registered = listTopLevelApiRoutes(api);
	return LEGACY_WORKSPACE_API_ROUTES.map(({ method, path }) => ({
		method,
		path: `/api${path}`,
		status: registered.has(`${method} ${path}`)
			? (200 as const)
			: (404 as const),
	}));
}

export type IntegrationUser = { userId: number; username: string };

/**
 * In-process isolation harness — no DB or real HTTP involved.
 * Verifies workspace boundary logic via the same pure services used by route handlers.
 */
export function createWorkspaceIntegrationHarness() {
	let nextUserId = 1;
	let nextWorkspaceId = 1;
	let nextCardId = 1;
	let nextColumnId = 1;
	let nextEventId = 1;

	const users = new Map<string, number>();
	const memberships = new Map<string, { role: string }>();
	const columnsByWorkspace = new Map<number, number[]>();
	const cards = new Map<
		number,
		{ id: number; workspaceId: number; title: string; columnId: number }
	>();
	const activities: Array<{ id: number; cardId: number; workspaceId: number }> =
		[];

	const boardService = createScopedBoardService({
		getMembership: async (workspaceId, userId) => {
			const role = memberships.get(`${workspaceId}:${userId}`);
			return role ? { role: role.role } : null;
		},
		getCardById: async (workspaceId, cardId) => {
			const card = cards.get(cardId);
			if (!card || card.workspaceId !== workspaceId) return null;
			return card;
		},
		getBoardRows: async () => [],
		getActivityRows: async (workspaceId) =>
			activities
				.filter((e) => e.workspaceId === workspaceId)
				.map((e) => ({ id: e.id, workspaceId: e.workspaceId, cardTitle: "" })),
	});

	return {
		async signIn(username: string): Promise<IntegrationUser> {
			if (!users.has(username)) {
				users.set(username, nextUserId++);
			}
			return { userId: users.get(username)!, username };
		},

		async createWorkspace(
			user: IntegrationUser,
			name: string,
		): Promise<{
			id: number;
			name: string;
			role: string;
			isPersonal: boolean;
		}> {
			const id = nextWorkspaceId++;
			memberships.set(`${id}:${user.userId}`, { role: "owner" });
			const columnId = nextColumnId++;
			columnsByWorkspace.set(id, [columnId]);
			return { id, name, role: "owner", isPersonal: false };
		},

		async createCard(
			user: IntegrationUser,
			workspaceId: number,
			opts: { title: string },
		): Promise<{ id: number; workspaceId: number; title: string }> {
			const membership = memberships.get(`${workspaceId}:${user.userId}`);
			if (!membership) throw new Error("not a workspace member");

			const columnId = columnsByWorkspace.get(workspaceId)?.[0];
			if (columnId === undefined) throw new Error("workspace has no columns");

			const id = nextCardId++;
			const card = { id, workspaceId, title: opts.title, columnId };
			cards.set(id, card);
			activities.push({ id: nextEventId++, cardId: id, workspaceId });
			return { id, workspaceId, title: opts.title };
		},

		async getCard(
			user: IntegrationUser,
			workspaceId: number,
			cardId: number,
		): Promise<
			{ status: 404 } | { id: number; workspaceId: number; title: string }
		> {
			const result = await boardService.getCard({
				userId: user.userId,
				workspaceId,
				cardId,
			});
			if ("status" in result) return { status: result.status };
			return result;
		},

		async getActivity(
			user: IntegrationUser,
			workspaceId: number,
		): Promise<Array<{ cardId: number; workspaceId: number }>> {
			const membership = memberships.get(`${workspaceId}:${user.userId}`);
			if (!membership) return [];

			return activities
				.filter((e) => e.workspaceId === workspaceId)
				.map((e) => ({ cardId: e.cardId, workspaceId: e.workspaceId }));
		},
	};
}
