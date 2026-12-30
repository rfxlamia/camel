import { beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";

// Mock fetch globally for API tests

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

const mockPublishAutoError = vi.fn();
vi.mock("./shared/ticketIntakeBus", () => ({
	publishAutoError: (...args: unknown[]) => mockPublishAutoError(...args),
}));

describe("api compatibility surface", () => {
	it("preserves all top-level and nested API method keys", async () => {
		const { api } = await import("./api");
		expect(Object.keys(api).sort()).toEqual(
			[
				"acceptInvite",
				"addChecklistItem",
				"addTrackerProjectManager",
				"addWorkspaceMember",
				"agentArtifactDownloadUrl",
				"applyTemplate",
				"approveAgentBoard",
				"askForEstimates",
				"cancelWorkspaceInvite",
				"changePassword",
				"chat",
				"connectAccount",
				"completeTrackerPhase",
				"connectGithubRepo",
				"convertTrackerMilestones",
				"createAgentBoard",
				"createCard",
				"createCardComment",
				"convertWorkItem",
				"createColumn",
				"createInviteLink",
				"createSubtask",
				"createTrackerDependency",
				"createTrackerEpic",
				"createTrackerItem",
				"createTrackerPhase",
				"createTrackerProject",
				"createTrackerSprint",
				"createTrackerVocabulary",
				"createWorkItem",
				"createWorkspace",
				"declineInvite",
				"deleteCard",
				"deleteCardAttachment",
				"deleteColumn",
				"deleteTrackerDependency",
				"deleteTrackerItem",
				"deleteTrackerPhase",
				"deleteTrackerProject",
				"deleteTrackerSprint",
				"deleteWorkItem",
				"deleteWorkspace",
				"disconnectAccount",
				"disconnectGithubRepo",
				"divideItemEstimate",
				"endTrackerSprint",
				"focus",
				"getActivity",
				"getAgentArtifact",
				"getAgentBoard",
				"getAgentBoards",
				"getAgentCardOutput",
				"getAvatar",
				"getBoard",
				"getCard",
				"getCardActivity",
				"getColumnDeletion",
				"getConnections",
				"getGithubConnection",
				"getInviteLink",
				"getItemEstimate",
				"getMessageThread",
				"getMetrics",
				"getMetricsHistory",
				"getMyWorkItem",
				"getNotifications",
				"getPresence",
				"getProjectActivity",
				"getSettings",
				"getSprintBurndown",
				"getSprintHistory",
				"getSprintProgress",
				"getSprintTrends",
				"getTrackerBaseline",
				"getTrackerProjectDeletion",
				"customizeProjectColumns",
				"getProjectColumnReturn",
				"returnProjectColumns",
				"getTimezone",
				"getTrackerChangelog",
				"getTrackerItem",
				"getWorkItem",
				"getWorkItemChangelog",
				"getWorkspaceMembers",
				"getWorkspaces",
				"heartbeat",
				"joinInviteLink",
				"leaveWorkspace",
				"listActiveMyWorkCandidates",
				"listAskablePeople",
				"listCardComments",
				"listChecklistItems",
				"listEstimateRequests",
				"listMessageThreads",
				"listMyWork",
				"listSessions",
				"listSubtasks",
				"listTrackerBaselines",
				"listTrackerDependencies",
				"listTrackerEpics",
				"listTrackerItems",
				"listTrackerMilestones",
				"listTrackerProjects",
				"listArchivedProjects",
				"archiveTrackerProject",
				"unarchiveTrackerProject",
				"listTrackerSprints",
				"listTrackerVocabularies",
				"listTrash",
				"listWorkItems",
				"listWorkspaceSprints",
				"login",
				"logout",
				"markAllNotificationsAsRead",
				"markCardNotificationsAsRead",
				"markMyWorkDone",
				"markNotificationAsRead",
				"me",
				"moveCard",
				"moveTaskInSprint",
				"previewInviteLink",
				"register",
				"removeAvatar",
				"removeChecklistItem",
				"removeTrackerProjectManager",
				"removeWorkspaceMember",
				"reopenTrackerPhase",
				"reorderTrackerItem",
				"reorderWorkItem",
				"resetSettings",
				"restoreFromTrash",
				"restoreProjectFromTrash",
				"retryAgentBoard",
				"revokeInviteLink",
				"revokeSession",
				"saveAvatar",
				"saveEstimateDraft",
				"saveEstimatePart",
				"saveTrackerBaseline",
				"sendAgentBoardMessage",
				"setPassword",
				"setTimezone",
				"setUsername",
				"startOAuth",
				"startTrackerSprint",
				"switchEstimateSource",
				"ticketIntake",
				"transferWorkspaceOwnership",
				"trashWorkItem",
				"updateCard",
				"updateChecklistItem",
				"updateColumn",
				"updateProfile",
				"updateSettings",
				"updateTrackerEpic",
				"updateTrackerItem",
				"updateTrackerPhase",
				"updateTrackerProject",
				"updateTrackerProjectSettings",
				"updateTrackerSprint",
				"updateWorkItem",
				"updateWorkspace",
				"updateWorkspaceMemberRole",
				"uploadCardAttachments",
				"uploadLogo",
			].sort(),
		);
		expect(Object.keys(api.chat).sort()).toEqual(
			[
				"createThread",
				"deleteThread",
				"downloadAttachment",
				"getMessages",
				"listThreads",
				"renameThread",
				"retryMessage",
				"sendMessage",
			].sort(),
		);
		expect(Object.keys(api.focus).sort()).toEqual([
			"get",
			"getConfig",
			"patch",
			"post",
		]);
		expect(Object.keys(api.ticketIntake).sort()).toEqual([
			"getChatLimit",
			"getConfig",
			"getHistory",
			"resubmit",
			"sendMessage",
			"submit",
		]);
	});

	it("exposes the compatibility runtime exports", async () => {
		const facade = await import("./api");
		expect(facade.ApiError).toBeTypeOf("function");
		expect(facade.configureRequestBoundaryForTests).toBeTypeOf("function");
		expect(facade.resetRequestBoundaryForTests).toBeTypeOf("function");
		expect(facade.cardAttachmentThumbnailUrl(1, 2, 3)).toContain("/thumbnail");
		expect(facade.cardAttachmentOriginalUrl(1, 2, 3)).toContain("/original");
		expect(facade.cardAttachmentDownloadUrl(1, 2, 3)).toContain("/download");
	});
});

describe("shared request boundary", () => {
	it("encodes the fallback workspace prefix in a work item PATCH", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: async () => ({}),
		});
		const { api } = await import("./api");
		await api.updateWorkItem(7, "?-1", { title: "New", version: 1 });
		const [path, options] = mockFetch.mock.calls.at(-1)!;
		const url = new URL(path, "https://example.test");
		expect(options.method).toBe("PATCH");
		expect(url.pathname).toBe("/api/workspaces/7/work-items/%3F-1");
		expect(url.search).toBe("");
	});

	it("retains the status in non-JSON logo upload failures", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: false,
			status: 503,
			json: () => Promise.reject(new SyntaxError("Not JSON")),
		});
		const { api, ApiError } = await import("./api");
		const failure = api.uploadLogo(7, new File(["logo"], "logo.png"));
		await expect(failure).rejects.toBeInstanceOf(ApiError);
		await expect(failure).rejects.toMatchObject({
			status: 503,
			message: "Upload failed (503)",
		});
	});

	it("routes OAuth through the boundary while retaining same-origin credentials", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () => Promise.resolve({}),
		});
		const { api } = await import("./api");
		await api.startOAuth("google");
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/auth/sign-in/social",
			expect.objectContaining({ method: "POST", credentials: "same-origin" }),
		);
	});

	it("avatar calls hit /avatars/me with the right verbs", async () => {
		mockFetch.mockClear();
		const config = {
			v: 1 as const,
			face: 1,
			hair: 2,
			eyes: 1,
			mouth: 1,
			outfit: 1,
			accessory: 1,
			facialHair: 1,
			bg: 0,
		};
		mockFetch
			.mockResolvedValueOnce({
				ok: true,
				status: 200,
				json: () => Promise.resolve({ config: null, parts: {} }),
			})
			.mockResolvedValueOnce({
				ok: true,
				status: 200,
				json: () => Promise.resolve({ config }),
			})
			.mockResolvedValueOnce({ ok: true, status: 204 });
		const { api } = await import("./api");

		await api.getAvatar();
		await api.saveAvatar(config);
		await api.removeAvatar();

		expect(
			mockFetch.mock.calls.map(([url, init]) => [url, init?.method]),
		).toEqual([
			["/api/avatars/me", undefined],
			["/api/avatars/me", "PUT"],
			["/api/avatars/me", "DELETE"],
		]);
		expect(JSON.parse(mockFetch.mock.calls[1][1].body)).toEqual(config);
	});

	it("updateTrackerProjectSettings patches only the settings it is given", async () => {
		mockFetch.mockClear();
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () => Promise.resolve({ id: 3 }),
		});
		const { api } = await import("./api");
		await api.updateTrackerProjectSettings(7, 3, {
			version: 4,
			sprintsEnabled: true,
		});
		const [url, init] = mockFetch.mock.calls[0];
		expect([url, init.method]).toEqual([
			"/api/workspaces/7/tracker/projects/3/settings",
			"PATCH",
		]);
		expect(JSON.parse(init.body)).toEqual({ version: 4, sprintsEnabled: true });
	});

	it("adds and removes a project manager by user id", async () => {
		mockFetch.mockClear();
		mockFetch.mockResolvedValue({
			ok: true,
			status: 200,
			json: () => Promise.resolve({ managers: [] }),
		});
		const { api } = await import("./api");
		await api.addTrackerProjectManager(7, 3, 42);
		await api.removeTrackerProjectManager(7, 3, 42);
		expect(
			mockFetch.mock.calls.map(([url, init]) => [url, init.method]),
		).toEqual([
			["/api/workspaces/7/tracker/projects/3/managers/42", "PUT"],
			["/api/workspaces/7/tracker/projects/3/managers/42", "DELETE"],
		]);
		mockFetch.mockReset();
	});

	it("changePassword posts current and new password to /auth/change-password", async () => {
		mockFetch.mockClear();
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () => Promise.resolve({ ok: true }),
		});
		const { api } = await import("./api");

		await api.changePassword("current-pass", "new-password-123");

		expect(mockFetch).toHaveBeenCalledWith(
			"/api/auth/change-password",
			expect.objectContaining({
				method: "POST",
				body: JSON.stringify({
					currentPassword: "current-pass",
					newPassword: "new-password-123",
				}),
			}),
		);
	});

	it("uses configured base URL and injected fetch, preserves 204, and parses ApiError", async () => {
		const injectedFetch = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce({ ok: true, status: 204 } as Response)
			.mockResolvedValueOnce({
				ok: false,
				status: 422,
				json: () =>
					Promise.resolve({ error: "Invalid request", code: "invalid" }),
			} as Response);
		const {
			api,
			configureRequestBoundaryForTests,
			resetRequestBoundaryForTests,
		} = await import("./api");
		configureRequestBoundaryForTests({
			baseUrl: "https://camel.test",
			fetchImpl: injectedFetch,
		});
		try {
			await expect(api.logout()).resolves.toBeUndefined();
			expect(injectedFetch).toHaveBeenNthCalledWith(
				1,
				"https://camel.test/api/auth/logout",
				expect.objectContaining({ credentials: "include" }),
			);
			await expect(api.me()).rejects.toMatchObject({
				status: 422,
				message: "Invalid request",
				code: "invalid",
			});
		} finally {
			resetRequestBoundaryForTests();
		}
	});
});

describe("Settings API methods", () => {
	it("getSettings returns SettingsMap", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () =>
				Promise.resolve({
					boardName: "Dev Team",
					logoPath: "/uploads/logo.png",
					version: 1,
				}),
		});

		const { api } = await import("./api");
		const result = await api.getSettings(7);
		expect(result).toEqual({
			boardName: "Dev Team",
			logoPath: "/uploads/logo.png",
			version: 1,
		});
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/settings",
			expect.any(Object),
		);
	});

	it("updateSettings sends PATCH with body", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () =>
				Promise.resolve({
					boardName: "New Name",
					logoPath: "/logo.png",
					version: 2,
				}),
		});

		const { api } = await import("./api");
		await api.updateSettings(7, [
			{ key: "board_name", textValue: "New Name", version: 1 },
		]);

		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/settings",
			expect.objectContaining({
				method: "PATCH",
			}),
		);
	});

	it("resetSettings sends DELETE", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 204,
			json: () => Promise.resolve(undefined),
		});

		const { api } = await import("./api");
		await api.resetSettings(7);

		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/settings",
			expect.objectContaining({ method: "DELETE" }),
		);
	});

	it("uploadLogo sends FormData via POST", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () =>
				Promise.resolve({
					boardName: "Camel",
					logoPath: "/uploads/new.png",
					version: 2,
				}),
		});

		const { api } = await import("./api");
		const file = new File(["test"], "logo.png", { type: "image/png" });
		const result = await api.uploadLogo(7, file);

		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/settings/logo",
			expect.objectContaining({ method: "POST" }),
		);
		expect(result.logoPath).toBe("/uploads/new.png");
	});
});

describe("scoped settings API", () => {
	it("uses workspace-prefixed settings paths and removes resetApp", async () => {
		mockFetch.mockClear();
		mockFetch.mockResolvedValue({
			ok: true,
			status: 200,
			json: () =>
				Promise.resolve({
					boardName: "Alpha",
					logoPath: "/logo.png",
					version: 1,
				}),
		});
		const { api } = await import("./api");

		await api.getSettings(7);
		await api.updateSettings(7, [
			{ key: "board_name", textValue: "Alpha", version: 1 },
		]);

		expect(mockFetch).toHaveBeenNthCalledWith(
			1,
			"/api/workspaces/7/settings",
			expect.any(Object),
		);
		expect(mockFetch).toHaveBeenNthCalledWith(
			2,
			"/api/workspaces/7/settings",
			expect.objectContaining({ method: "PATCH" }),
		);
		expect("resetApp" in api).toBe(false);
	});
});

describe("scoped board API paths", () => {
	it("serializes additive Board create metadata", async () => {
		mockFetch.mockClear();
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 201,
			json: () => Promise.resolve({}),
		});
		const { api } = await import("./api");

		await api.createCard(7, {
			columnId: 1,
			title: "Plan release",
			assigneeIds: [2, 3],
			priorityId: 4,
			labelIds: [5, 6],
			projectId: 8,
			phaseId: 9,
			dueDate: "2026-09-30",
		});

		const body = JSON.parse(mockFetch.mock.calls[0][1].body as string);
		expect(body).toMatchObject({
			columnId: 1,
			title: "Plan release",
			description: "",
			assigneeIds: [2, 3],
			priorityId: 4,
			labelIds: [5, 6],
			projectId: 8,
			phaseId: 9,
			dueDate: "2026-09-30",
		});
		expect(body).not.toHaveProperty("statusId");
	});

	it("preserves Board structured field errors", async () => {
		mockFetch.mockClear();
		mockFetch.mockResolvedValueOnce({
			ok: false,
			status: 400,
			json: () =>
				Promise.resolve({
					error: "Some task fields are invalid",
					fieldErrors: {
						assigneeIds: "Assignee is no longer available",
						projectId: "Project is no longer available",
					},
				}),
		});
		const { api } = await import("./api");

		await expect(
			api.createCard(7, { columnId: 1, title: "Plan release" }),
		).rejects.toMatchObject({
			message: "Some task fields are invalid",
			status: 400,
			fieldErrors: {
				assigneeIds: "Assignee is no longer available",
				projectId: "Project is no longer available",
			},
		});
	});

	it("prefixes board, metrics, activity, presence, and card methods with workspace id", async () => {
		mockFetch.mockClear();
		mockFetch.mockResolvedValue({
			ok: true,
			status: 200,
			json: () => Promise.resolve({}),
		});
		const { api } = await import("./api");

		await api.getBoard(7);
		await api.getMetrics(7);
		await api.getMetricsHistory(7);
		await api.getMetrics(7, 23);
		await api.getMetricsHistory(7, 8, 23);
		await api.getActivity(7);
		await api.getPresence(7);
		await api.getCard(7, 42);
		await api.createCard(7, { columnId: 1, title: "New" });
		await api.moveCard(7, 42, { toColumnId: 2, index: 3, version: 3 });

		const paths = mockFetch.mock.calls.map(([path]) => path);
		expect(paths).toEqual([
			"/api/workspaces/7/board",
			"/api/workspaces/7/metrics",
			"/api/workspaces/7/metrics/history",
			"/api/workspaces/7/metrics?projectId=23",
			"/api/workspaces/7/metrics/history?weeks=8&projectId=23",
			"/api/workspaces/7/activity",
			"/api/workspaces/7/presence",
			"/api/workspaces/7/cards/42",
			"/api/workspaces/7/cards",
			"/api/workspaces/7/cards/42/move",
		]);

		const moveCall = mockFetch.mock.calls.find(
			([path]) => path === "/api/workspaces/7/cards/42/move",
		);
		expect(moveCall).toBeDefined();
		const moveBody = JSON.parse((moveCall![1] as RequestInit).body as string);
		expect(moveBody).toEqual({ toColumnId: 2, index: 3, version: 3 });
		expect(moveBody).not.toHaveProperty("position");

		await api.deleteColumn(7, 5);
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/columns/5",
			expect.objectContaining({ method: "DELETE" }),
		);
	});
});

describe("workspace create and invite API contracts", () => {
	it("creates workspaces and accepts invites through scoped endpoints", async () => {
		mockFetch.mockClear();
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () =>
				Promise.resolve({
					id: 9,
					name: "Launch",
					role: "owner",
					isPersonal: false,
				}),
		});
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () => Promise.resolve({ workspaceId: 7, role: "member" }),
		});
		const { api } = await import("./api");

		await api.createWorkspace({ name: "Launch" });
		await api.acceptInvite(7, 12);

		expect(mockFetch).toHaveBeenNthCalledWith(
			1,
			"/api/workspaces",
			expect.objectContaining({ method: "POST" }),
		);
		expect(mockFetch).toHaveBeenNthCalledWith(
			2,
			"/api/workspaces/7/invites/12/accept",
			expect.objectContaining({ method: "POST" }),
		);
	});

	it("surfaces the server's 409 conflict message for create and accept failures", async () => {
		mockFetch.mockClear();
		mockFetch.mockResolvedValue({
			ok: false,
			status: 409,
			json: () =>
				Promise.resolve({
					error: "User is already a member of this workspace",
				}),
		});
		const { api } = await import("./api");

		await expect(api.createWorkspace({ name: "Extra" })).rejects.toMatchObject({
			status: 409,
			message: "User is already a member of this workspace",
		});
		await expect(api.acceptInvite(7, 12)).rejects.toMatchObject({
			status: 409,
			message: "User is already a member of this workspace",
		});
	});
});

describe("workspace API methods", () => {
	it("calls documented workspace and membership endpoints", async () => {
		mockFetch.mockClear();
		mockFetch.mockResolvedValue({
			ok: true,
			status: 200,
			json: () => Promise.resolve({}),
		});
		const { api } = await import("./api");

		await api.getWorkspaces();
		await api.createWorkspace({ name: "Launch" });
		await api.updateWorkspace(7, { name: "Renamed" });
		await api.getWorkspaceMembers(7);
		await api.addWorkspaceMember(7, { username: "iris" });
		await api.removeWorkspaceMember(7, 3);
		await api.updateWorkspaceMemberRole(7, 3, { role: "admin" });
		await api.acceptInvite(7, 12);
		await api.declineInvite(7, 12);
		await api.transferWorkspaceOwnership(7, {
			newOwnerId: 2,
			previousOwnerRole: "admin",
		});
		await api.deleteWorkspace(7);
		await api.leaveWorkspace(7);

		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces",
			expect.any(Object),
		);
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces",
			expect.objectContaining({ method: "POST" }),
		);
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7",
			expect.objectContaining({ method: "PATCH" }),
		);
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/members",
			expect.any(Object),
		);
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/members",
			expect.objectContaining({ method: "POST" }),
		);
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/members/3",
			expect.objectContaining({ method: "DELETE" }),
		);
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/members/3",
			expect.objectContaining({
				method: "PATCH",
				body: JSON.stringify({ role: "admin" }),
			}),
		);
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/invites/12/accept",
			expect.objectContaining({ method: "POST" }),
		);
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/invites/12",
			expect.objectContaining({ method: "DELETE" }),
		);
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/transfer-ownership",
			expect.objectContaining({ method: "POST" }),
		);
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7",
			expect.objectContaining({ method: "DELETE" }),
		);
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/leave",
			expect.objectContaining({ method: "POST" }),
		);
	});
});

describe("Agent API methods", () => {
	it("createAgentBoard sends POST with intent and returns boardId + explanation", async () => {
		mockFetch.mockClear();
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () =>
				Promise.resolve({ boardId: 1, explanation: "Created 3 columns" }),
		});
		const { api } = await import("./api");

		const result = await api.createAgentBoard(7, "Build a task tracker");
		expect(result).toEqual({ boardId: 1, explanation: "Created 3 columns" });
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/agent/boards",
			expect.objectContaining({ method: "POST" }),
		);
	});

	it("sendAgentBoardMessage sends POST with message", async () => {
		mockFetch.mockClear();
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () =>
				Promise.resolve({ explanation: "Updated", boardUpdated: true }),
		});
		const { api } = await import("./api");

		const result = await api.sendAgentBoardMessage(
			7,
			1,
			"Add a testing column",
		);
		expect(result).toEqual({ explanation: "Updated", boardUpdated: true });
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/agent/boards/1/message",
			expect.objectContaining({ method: "POST" }),
		);
	});

	it("retryAgentBoard POSTs to the dedicated retry endpoint and returns boardId", async () => {
		mockFetch.mockClear();
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () => Promise.resolve({ boardId: 12 }),
		});
		const { api } = await import("./api");

		await expect(api.retryAgentBoard(7, 12)).resolves.toEqual({ boardId: 12 });
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/agent/boards/12/retry",
			expect.objectContaining({ method: "POST" }),
		);
		expect((mockFetch.mock.calls[0][1] as RequestInit).body).toBeUndefined();
	});

	it("approveAgentBoard sends POST and returns void (204)", async () => {
		mockFetch.mockClear();
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 204,
		});
		const { api } = await import("./api");

		const result = await api.approveAgentBoard(7, 1);
		expect(result).toBeUndefined();
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/agent/boards/1/approve",
			expect.objectContaining({ method: "POST" }),
		);
	});

	it("getAgentBoards returns array of boards", async () => {
		mockFetch.mockClear();
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () =>
				Promise.resolve([
					{
						id: 1,
						workspaceId: 7,
						templateId: "kanban",
						originalIntent: "Build a tracker",
						status: "approved",
						executionStatus: "done",
						createdAt: "2026-06-14T00:00:00Z",
						columns: [],
					},
				]),
		});
		const { api } = await import("./api");

		const result = await api.getAgentBoards(7);
		expect(result).toHaveLength(1);
		expect(result[0].status).toBe("approved");
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/agent/boards",
			expect.any(Object),
		);
	});

	it("getAgentBoard returns single board by id", async () => {
		mockFetch.mockClear();
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () =>
				Promise.resolve({
					id: 1,
					workspaceId: 7,
					templateId: "kanban",
					originalIntent: "Build a tracker",
					status: "pending",
					executionStatus: "idle",
					retryOfBoardId: 9,
					createdAt: "2026-06-14T00:00:00Z",
					columns: [
						{
							id: 10,
							slug: "research",
							name: "Research",
							position: 1,
							reasoning: true,
							systemPrompt: "You are a researcher",
							cards: [],
						},
					],
				}),
		});
		const { api } = await import("./api");

		const result = await api.getAgentBoard(7, 1);
		expect(result.id).toBe(1);
		expect(result.retryOfBoardId).toBe(9);
		expectTypeOf(result.retryOfBoardId).toEqualTypeOf<number | null>();
		expect(result.columns).toHaveLength(1);
		expect(result.columns[0].slug).toBe("research");
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/agent/boards/1",
			expect.any(Object),
		);
	});

	it("getAgentCardOutput returns output for a column slug", async () => {
		mockFetch.mockClear();
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () =>
				Promise.resolve({
					columnSlug: "research",
					output: "Here is the research output.",
					thinking: "Let me analyze...",
				}),
		});
		const { api } = await import("./api");

		const result = await api.getAgentCardOutput(7, 1, "research");
		expect(result.columnSlug).toBe("research");
		expect(result.output).toBe("Here is the research output.");
		expect(result.thinking).toBe("Let me analyze...");
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/agent/boards/1/outputs/research",
			expect.any(Object),
		);
	});
});

describe("template batch API", () => {
	it("applyTemplate POSTs to /columns/batch with {templateName, columns}", async () => {
		mockFetch.mockClear();
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 201,
			json: () => Promise.resolve([]),
		});
		const { api } = await import("./api");

		const columns = [
			{
				title: "Backlog",
				color: "powder-blue" as const,
				wipLimit: null,
				policy: "Ideas.",
				isDone: false,
			},
		];
		await api.applyTemplate(7, { templateName: "Software Dev", columns });

		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/columns/batch",
			expect.objectContaining({ method: "POST" }),
		);
		const body = JSON.parse(mockFetch.mock.calls[0][1].body as string);
		expect(body).toEqual({ templateName: "Software Dev", columns });
	});
});

describe("sendAgentBoardMessage structured payloads", () => {
	it("sends { message: string } body when called with a string argument", async () => {
		mockFetch.mockClear();
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () =>
				Promise.resolve({ explanation: "Got it", boardUpdated: false }),
		});
		const { api } = await import("./api");

		await api.sendAgentBoardMessage(7, 1, "What about subsidies?");

		const body = JSON.parse(mockFetch.mock.calls[0][1].body as string);
		expect(body).toEqual({ message: "What about subsidies?" });
	});

	it("sends { action: 'confirm_regenerate' } body when called with structured payload", async () => {
		mockFetch.mockClear();
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () =>
				Promise.resolve({ explanation: "Regenerating...", boardUpdated: true }),
		});
		const { api } = await import("./api");

		await api.sendAgentBoardMessage(7, 1, { action: "confirm_regenerate" });

		const body = JSON.parse(mockFetch.mock.calls[0][1].body as string);
		expect(body).toEqual({ action: "confirm_regenerate" });
	});

	it("sends { action: 'cancel_regenerate' } body when called with structured payload", async () => {
		mockFetch.mockClear();
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () =>
				Promise.resolve({ explanation: "Cancelled.", boardUpdated: false }),
		});
		const { api } = await import("./api");

		await api.sendAgentBoardMessage(7, 1, { action: "cancel_regenerate" });

		const body = JSON.parse(mockFetch.mock.calls[0][1].body as string);
		expect(body).toEqual({ action: "cancel_regenerate" });
	});

	it("preserves the POST method and correct URL for all payload types", async () => {
		mockFetch.mockClear();
		mockFetch.mockResolvedValue({
			ok: true,
			status: 200,
			json: () => Promise.resolve({ explanation: "ok", boardUpdated: false }),
		});
		const { api } = await import("./api");

		await api.sendAgentBoardMessage(7, 1, "hello");
		await api.sendAgentBoardMessage(7, 1, { action: "confirm_regenerate" });

		expect(mockFetch.mock.calls[0][0]).toBe(
			"/api/workspaces/7/agent/boards/1/message",
		);
		expect(mockFetch.mock.calls[0][1]).toMatchObject({ method: "POST" });
		expect(mockFetch.mock.calls[1][0]).toBe(
			"/api/workspaces/7/agent/boards/1/message",
		);
		expect(mockFetch.mock.calls[1][1]).toMatchObject({ method: "POST" });
	});
});

describe("user-initiated auto-error bus", () => {
	beforeEach(() => {
		mockFetch.mockReset();
		mockPublishAutoError.mockReset();
	});

	function mockError(status: number, message: string) {
		mockFetch.mockResolvedValueOnce({
			ok: false,
			status,
			json: () => Promise.resolve({ error: message }),
		});
	}

	it("publishes auto-error on tagged updateCard 500+", async () => {
		mockError(500, "Internal Server Error");
		const { api } = await import("./api");

		await expect(
			api.updateCard(7, 42, { title: "New", version: 1 }),
		).rejects.toMatchObject({ status: 500 });

		expect(mockPublishAutoError).toHaveBeenCalledTimes(1);
		expect(mockPublishAutoError).toHaveBeenCalledWith(
			expect.objectContaining({
				endpoint: "/api/workspaces/7/cards/42",
				status: 500,
				message: "Internal Server Error",
				userAction: "Save",
				timestamp: expect.any(String),
			}),
		);
	});

	it("publishes auto-error on tagged createCard 500+", async () => {
		mockError(503, "Service Unavailable");
		const { api } = await import("./api");

		await expect(
			api.createCard(7, { columnId: 1, title: "New" }),
		).rejects.toMatchObject({ status: 503 });

		expect(mockPublishAutoError).toHaveBeenCalledWith(
			expect.objectContaining({
				endpoint: "/api/workspaces/7/cards",
				status: 503,
				userAction: "submit",
			}),
		);
	});

	it("publishes auto-error on tagged moveCard 500+", async () => {
		mockError(500, "Server error");
		const { api } = await import("./api");

		await expect(
			api.moveCard(7, 42, { toColumnId: 2, index: 0, version: 1 }),
		).rejects.toMatchObject({ status: 500 });

		expect(mockPublishAutoError).toHaveBeenCalledWith(
			expect.objectContaining({
				endpoint: "/api/workspaces/7/cards/42/move",
				status: 500,
				userAction: "drag-drop",
			}),
		);
	});

	it("does not publish auto-error on tagged 400-class errors", async () => {
		mockError(409, "Conflict");
		const { api } = await import("./api");

		await expect(
			api.updateCard(7, 42, { title: "New", version: 1 }),
		).rejects.toMatchObject({ status: 409 });

		expect(mockPublishAutoError).not.toHaveBeenCalled();
	});

	it("does not publish auto-error on untagged 500+ background calls", async () => {
		mockFetch
			.mockResolvedValueOnce({
				ok: false,
				status: 500,
				json: () => Promise.resolve({ error: "fail" }),
			})
			.mockResolvedValueOnce({
				ok: false,
				status: 500,
				json: () => Promise.resolve({ error: "fail" }),
			})
			.mockResolvedValueOnce({
				ok: false,
				status: 500,
				json: () => Promise.resolve({ error: "fail" }),
			});
		const { api } = await import("./api");

		await expect(api.heartbeat(7)).rejects.toMatchObject({ status: 500 });
		await expect(api.getPresence(7)).rejects.toMatchObject({ status: 500 });
		await expect(api.getNotifications(7)).rejects.toMatchObject({
			status: 500,
		});

		expect(mockPublishAutoError).not.toHaveBeenCalled();
	});
});

describe("chat API methods", () => {
	beforeEach(() => mockFetch.mockReset());

	it("api.chat.listThreads GETs /api/chat/threads", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () => Promise.resolve([{ id: 1, title: "Untitled" }]),
		});
		const { api } = await import("./api");
		const threads = await api.chat.listThreads();
		expect(threads).toEqual([{ id: 1, title: "Untitled" }]);
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/chat/threads",
			expect.objectContaining({ credentials: "include" }),
		);
	});

	it("api.chat.createThread POSTs /api/chat/threads", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () => Promise.resolve({ id: 2, title: "Untitled" }),
		});
		const { api } = await import("./api");
		await api.chat.createThread();
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/chat/threads",
			expect.objectContaining({ method: "POST" }),
		);
	});

	it("api.chat.renameThread PATCHes thread title", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () => Promise.resolve({ id: 1, title: "Renamed" }),
		});
		const { api } = await import("./api");
		await api.chat.renameThread(1, "Renamed");
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/chat/threads/1",
			expect.objectContaining({ method: "PATCH" }),
		);
	});

	it("api.chat.getMessages returns thinking and toolTrace fields", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () =>
				Promise.resolve([
					{
						id: 10,
						role: "assistant",
						content: "Hi",
						thinking: "thought",
						toolTrace: [{ toolName: "web_search" }],
					},
				]),
		});
		const { api } = await import("./api");
		const msgs = await api.chat.getMessages(1);
		expect(msgs[0].thinking).toBe("thought");
		expect(msgs[0].toolTrace).toHaveLength(1);
	});

	it("api.chat.sendMessage returns ReadableStream body", async () => {
		const stream = new ReadableStream({
			start(controller) {
				controller.enqueue(new TextEncoder().encode('{"type":"done"}\n'));
				controller.close();
			},
		});
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			body: stream,
		});
		const { api } = await import("./api");
		const body = await api.chat.sendMessage(1, "hello", { workspaceId: 7 });
		expect(body).toBeInstanceOf(ReadableStream);
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/chat/threads/1/messages",
			expect.objectContaining({
				body: JSON.stringify({ message: "hello", workspaceId: 7 }),
			}),
		);
	});

	it("api.chat.downloadAttachment GETs attachment by id", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			blob: () => Promise.resolve(new Blob(["# Report"])),
		});
		const { api } = await import("./api");
		await api.chat.downloadAttachment(5);
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/chat/attachments/5",
			expect.objectContaining({ credentials: "include" }),
		);
	});

	it("api.chat.retryMessage POSTs retry action", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			body: new ReadableStream(),
		});
		const { api } = await import("./api");
		await api.chat.retryMessage(1, 42);
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/chat/threads/1/messages",
			expect.objectContaining({
				method: "POST",
				body: JSON.stringify({ action: "retry", messageId: 42 }),
			}),
		);
	});
});

describe("ticketIntake API methods", () => {
	beforeEach(() => {
		mockFetch.mockReset();
	});

	it("sendMessage POSTs to ticket-intake/chat", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () => Promise.resolve({ ready: false, question: "Bug?" }),
		});
		const { api } = await import("./api");

		const result = await api.ticketIntake.sendMessage(7, {
			message: "kanban broken",
			isFirstTurn: true,
		});

		expect(result).toEqual({ ready: false, question: "Bug?" });
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/ticket-intake/chat",
			expect.objectContaining({ method: "POST" }),
		);
		const body = JSON.parse(mockFetch.mock.calls[0][1].body as string);
		expect(body).toEqual({ message: "kanban broken", isFirstTurn: true });
	});

	it("submit POSTs to ticket-intake/submit", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 202,
			json: () => Promise.resolve({ status: "submitting" }),
		});
		const { api } = await import("./api");

		const result = await api.ticketIntake.submit(7, {
			title: "Bug",
			description: "desc",
			type: "Bug",
			cardId: 42,
		});

		expect(result).toEqual({ status: "submitting" });
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/ticket-intake/submit",
			expect.objectContaining({ method: "POST" }),
		);
	});

	it("resubmit POSTs to ticket-intake/resubmit", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 202,
			json: () => Promise.resolve({ status: "submitting" }),
		});
		const { api } = await import("./api");

		await api.ticketIntake.resubmit(7, {
			title: "Bug",
			description: "desc",
			type: "Bug",
		});

		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/ticket-intake/resubmit",
			expect.objectContaining({ method: "POST" }),
		);
	});

	it("getHistory GETs ticket-intake/history with cardId", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: () => Promise.resolve({ tickets: [] }),
		});
		const { api } = await import("./api");

		const result = await api.ticketIntake.getHistory(7, 42);

		expect(result).toEqual({ tickets: [] });
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/ticket-intake/history?cardId=42",
			expect.any(Object),
		);
	});
});

describe("card attachment API methods", () => {
	beforeEach(() => {
		document.cookie = "csrf_token=test-csrf-token";
		mockFetch.mockReset();
	});

	it("uploadCardAttachments POSTs FormData to the scoped attachment route", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 201,
			json: () =>
				Promise.resolve({
					attachments: [
						{
							id: 9,
							thumbnailUrl:
								"/api/workspaces/7/cards/42/attachments/9/thumbnail",
							originalUrl: "/api/workspaces/7/cards/42/attachments/9/original",
							downloadUrl:
								"/api/workspaces/7/cards/42/attachments/9/original/download",
							mimeType: "image/png",
							createdAt: "2026-09-05T10:00:00.000Z",
						},
					],
					acceptedCount: 1,
					addedCount: 1,
					rejectedCount: 0,
					requestedCount: 1,
					total: 1,
					totalCount: 1,
					limit: 3,
				}),
		});

		const { api } = await import("./api");
		const thumbnail = new File(["thumb"], "thumb.png", { type: "image/png" });
		const original = new File(["orig"], "orig.png", { type: "image/png" });

		await api.uploadCardAttachments(7, 42, [{ thumbnail, original }]);

		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/cards/42/attachments",
			expect.objectContaining({
				method: "POST",
				body: expect.any(FormData),
			}),
		);
		const init = mockFetch.mock.calls[0]![1] as RequestInit;
		const headers = init.headers as Headers;
		expect(headers.get("Content-Type")).toBeNull();
		expect(headers.get("X-CSRF-Token")).toBe("test-csrf-token");
		const formData = init.body as FormData;
		expect(formData.getAll("thumbnail")).toHaveLength(1);
		expect(formData.getAll("original")).toHaveLength(1);
	});

	it("deleteCardAttachment DELETEs the scoped attachment route with CSRF", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 204,
			json: () => Promise.resolve(undefined),
		});

		const { api } = await import("./api");
		await api.deleteCardAttachment(7, 42, 9);

		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/cards/42/attachments/9",
			expect.objectContaining({ method: "DELETE" }),
		);
		const init = mockFetch.mock.calls[0]![1] as RequestInit;
		const headers = init.headers as Headers;
		expect(headers.get("X-CSRF-Token")).toBe("test-csrf-token");
	});

	it("createCard with staged pairs sends multipart FormData and metadata", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 201,
			json: () =>
				Promise.resolve({
					id: 55,
					columnId: 1,
					title: "With image",
					description: "",
					position: 1,
					version: 1,
					createdAt: "2026-09-05T10:00:00.000Z",
					updatedAt: "2026-09-05T10:00:00.000Z",
					startedAt: null,
					doneAt: null,
					dueDate: null,
					assignees: [],
				}),
		});

		const { api } = await import("./api");
		const thumbnail = new File(["thumb"], "thumb.png", { type: "image/png" });
		const original = new File(["orig"], "orig.png", { type: "image/png" });

		await api.createCard(7, {
			columnId: 1,
			title: "With image",
			assigneeIds: [2],
			epicId: 40,
			attachments: [{ thumbnail, original }],
		});

		expect(mockFetch).toHaveBeenCalledWith(
			"/api/workspaces/7/cards",
			expect.objectContaining({
				method: "POST",
				body: expect.any(FormData),
			}),
		);
		const init = mockFetch.mock.calls[0]![1] as RequestInit;
		const headers = init.headers as Headers;
		expect(headers.get("Content-Type")).toBeNull();
		expect(headers.get("X-CSRF-Token")).toBe("test-csrf-token");
		const formData = init.body as FormData;
		const metadata = JSON.parse(formData.get("metadata") as string);
		expect(metadata).toMatchObject({
			columnId: 1,
			title: "With image",
			description: "",
			assigneeIds: [2],
			epicId: 40,
		});
		expect(formData.getAll("thumbnail")).toHaveLength(1);
		expect(formData.getAll("original")).toHaveLength(1);
	});

	it("createCard without attachments keeps JSON serialization", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 201,
			json: () => Promise.resolve({ id: 1 }),
		});

		const { api } = await import("./api");
		await api.createCard(7, { columnId: 1, title: "Plain card", epicId: 40 });

		const init = mockFetch.mock.calls[0]![1] as RequestInit;
		expect(init.body).not.toBeInstanceOf(FormData);
		expect(JSON.parse(init.body as string)).toMatchObject({
			columnId: 1,
			title: "Plain card",
			epicId: 40,
		});
		const headers = init.headers as Headers;
		expect(headers.get("Content-Type")).toBe("application/json");
	});
});

describe("unified 400 body parsing", () => {
	beforeEach(() => {
		mockFetch.mockReset();
	});

	it("surfaces workspaceId must be an integer from the error field", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: false,
			status: 400,
			json: () => Promise.resolve({ error: "workspaceId must be an integer" }),
		});
		const { api } = await import("./api");

		await expect(api.getSettings(7)).rejects.toMatchObject({
			message: "workspaceId must be an integer",
			status: 400,
		});
	});

	it("surfaces username hyphen wording from the error field", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: false,
			status: 400,
			json: () =>
				Promise.resolve({
					error:
						"Username must be 3-32 characters: letters, numbers, underscore.",
				}),
		});
		const { api } = await import("./api");

		await expect(api.register("ab", "validpass1", "Abe")).rejects.toMatchObject(
			{
				message:
					"Username must be 3-32 characters: letters, numbers, underscore.",
				status: 400,
			},
		);
	});

	it("surfaces Invalid params from the error field", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: false,
			status: 400,
			json: () => Promise.resolve({ error: "Invalid params" }),
		});
		const { api } = await import("./api");

		await expect(api.getSettings(7)).rejects.toMatchObject({
			message: "Invalid params",
			status: 400,
		});
	});
});

describe("specialized requests share the transport contract", () => {
	it("retains OAuth redirect behavior even for non-success JSON responses", async () => {
		const { api } = await import("./api");
		const location = { href: "https://camel.test/login" };
		vi.stubGlobal("window", { location });
		mockFetch.mockResolvedValueOnce({
			ok: false,
			status: 400,
			json: () => Promise.resolve({ url: "https://provider.test/authorize" }),
		});
		try {
			await api.startOAuth("google");
			expect(location.href).toBe("https://provider.test/authorize");
		} finally {
			vi.unstubAllGlobals();
			vi.stubGlobal("fetch", mockFetch);
		}
	});

	it.each([
		"upload",
		"OAuth",
	] as const)("still parses the specialized %s response on 204", async (kind) => {
		const parseError = new SyntaxError("Unexpected end of JSON input");
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 204,
			json: () => Promise.reject(parseError),
		});
		const { api } = await import("./api");
		await expect(
			kind === "upload"
				? api.uploadLogo(7, new File(["logo"], "logo.png"))
				: api.startOAuth("google"),
		).rejects.toBe(parseError);
	});

	beforeEach(() => {
		mockFetch.mockReset();
		mockPublishAutoError.mockReset();
		document.cookie = "csrf_token=csrf%20token";
	});

	it("uses configured fetch/base URL for stream, blob, upload, and OAuth", async () => {
		const stream = new ReadableStream<Uint8Array>();
		const blob = new Blob(["report"], { type: "text/plain" });
		const injected = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce({
				ok: true,
				status: 200,
				body: stream,
			} as Response)
			.mockResolvedValueOnce({
				ok: true,
				status: 200,
				blob: () => Promise.resolve(blob),
			} as Response)
			.mockResolvedValueOnce({
				ok: true,
				status: 200,
				json: () => Promise.resolve({ logoPath: "logo.png" }),
			} as Response)
			.mockResolvedValueOnce({
				ok: false,
				status: 400,
				json: () => Promise.resolve({}),
			} as Response);
		const {
			api,
			configureRequestBoundaryForTests,
			resetRequestBoundaryForTests,
		} = await import("./api");
		configureRequestBoundaryForTests({
			baseUrl: "https://camel.test",
			fetchImpl: injected,
		});
		try {
			await expect(
				api.chat.sendMessage(3, "hello", { workspaceId: 0 }),
			).resolves.toBe(stream);
			await expect(api.chat.downloadAttachment(5)).resolves.toBe(blob);
			await expect(
				api.uploadLogo(7, new File(["logo"], "logo.png")),
			).resolves.toEqual({ logoPath: "logo.png" });
			// OAuth deliberately parses even a non-success JSON response and only
			// redirects when a URL exists, just like the original direct fetch.
			await expect(api.startOAuth("github")).resolves.toBeUndefined();
			expect(injected.mock.calls.map(([url]) => url)).toEqual([
				"https://camel.test/api/chat/threads/3/messages",
				"https://camel.test/api/chat/attachments/5",
				"https://camel.test/api/workspaces/7/settings/logo",
				"https://camel.test/api/auth/sign-in/social",
			]);
			const inits = injected.mock.calls.map(([, init]) => init!);
			expect(inits.map((init) => init.credentials)).toEqual([
				"include",
				"include",
				"same-origin",
				"same-origin",
			]);
			expect(inits[0].method).toBe("POST");
			expect(JSON.parse(inits[0].body as string)).toEqual({
				message: "hello",
				workspaceId: 0,
			});
			expect((inits[0].headers as Headers).get("X-CSRF-Token")).toBe(
				"csrf token",
			);
			expect((inits[1].headers as Headers).get("X-CSRF-Token")).toBeNull();
			expect((inits[1].headers as Headers).get("Content-Type")).toBe(
				"application/json",
			);
			const upload = inits[2];
			expect(upload.method).toBe("POST");
			expect((upload.headers as Headers).get("Content-Type")).toBeNull();
			expect((upload.headers as Headers).get("X-CSRF-Token")).toBe(
				"csrf token",
			);
			expect([...(upload.body as FormData).keys()]).toEqual(["logo"]);
			expect(((upload.body as FormData).get("logo") as File).name).toBe(
				"logo.png",
			);
			expect((inits[3].headers as Headers).get("X-CSRF-Token")).toBe(
				"csrf token",
			);
			expect(JSON.parse(inits[3].body as string)).toEqual({
				provider: "github",
				callbackURL: "/api/auth/complete-oauth",
				redirect: false,
			});
			expect(mockFetch).not.toHaveBeenCalled();
		} finally {
			resetRequestBoundaryForTests();
			stream.cancel();
		}
	});

	it.each([
		"stream",
		"blob",
		"upload",
	] as const)("preserves shared structured JSON errors for %s", async (kind) => {
		const session = { id: 9, state: "paused" };
		mockFetch.mockResolvedValueOnce({
			ok: false,
			status: 503,
			json: () =>
				Promise.resolve({
					error: "error",
					message: "preferred message",
					code: "busy",
					retryAfterMs: 800,
					fieldErrors: { title: "invalid" },
					session,
				}),
		});
		const { api, ApiError } = await import("./api");
		const promise =
			kind === "stream"
				? api.chat.retryMessage(1, 2)
				: kind === "blob"
					? api.chat.downloadAttachment(2)
					: api.uploadLogo(7, new File(["logo"], "logo.png"));
		await expect(promise).rejects.toBeInstanceOf(ApiError);
		await expect(promise).rejects.toMatchObject({
			status: 503,
			message: "preferred message",
			code: "busy",
			retryAfterMs: 800,
			fieldErrors: { title: "invalid" },
			session,
		});
		expect(mockPublishAutoError).not.toHaveBeenCalled();
	});

	it.each([
		"stream",
		"blob",
	] as const)("retains non-JSON failure status for %s", async (kind) => {
		mockFetch.mockResolvedValueOnce({
			ok: false,
			status: 502,
			json: () => Promise.reject(new SyntaxError("HTML")),
		});
		const { api } = await import("./api");
		await expect(
			kind === "stream"
				? api.chat.sendMessage(1, "hello")
				: api.chat.downloadAttachment(2),
		).rejects.toMatchObject({ status: 502, message: "Request failed (502)" });
	});

	it("rejects an empty stream without attempting JSON parsing", async () => {
		const json = vi.fn();
		mockFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			body: null,
			json,
		});
		const { api } = await import("./api");
		await expect(api.chat.sendMessage(1, "hello")).rejects.toMatchObject({
			status: 200,
			message: "Empty response body",
		});
		expect(json).not.toHaveBeenCalled();
	});

	it("retains both chat message response shapes", async () => {
		const messages = [{ id: 1, role: "assistant", content: "hello" }];
		mockFetch
			.mockResolvedValueOnce({
				ok: true,
				status: 200,
				json: () => Promise.resolve(messages),
			})
			.mockResolvedValueOnce({
				ok: true,
				status: 200,
				json: () => Promise.resolve({ id: 3, messages }),
			});
		const { api } = await import("./api");
		await expect(api.chat.getMessages(3)).resolves.toBe(messages);
		await expect(api.chat.getMessages(3)).resolves.toBe(messages);
	});

	it("preserves multipart tagged errors and all staged metadata", async () => {
		mockFetch.mockResolvedValueOnce({
			ok: false,
			status: 500,
			json: () => Promise.resolve({ error: "failed" }),
		});
		const { api } = await import("./api");
		const pair = {
			thumbnail: new File(["thumb"], "thumb.png"),
			original: new File(["original"], "original.png"),
		};
		const metadata = {
			columnId: 1,
			title: "Card",
			description: "details",
			assigneeIds: [2],
			priorityId: 3,
			labelIds: [4],
			projectId: 5,
			phaseId: 6,
			dueDate: "2026-10-01",
		};
		await expect(
			api.createCard(7, { ...metadata, attachments: [pair, pair] }),
		).rejects.toMatchObject({ status: 500 });
		const form = mockFetch.mock.calls[0][1].body as FormData;
		expect(JSON.parse(form.get("metadata") as string)).toEqual(metadata);
		expect(form.getAll("thumbnail")).toHaveLength(2);
		expect(form.getAll("original")).toHaveLength(2);
		expect(mockPublishAutoError).toHaveBeenCalledWith(
			expect.objectContaining({
				endpoint: "/api/workspaces/7/cards",
				userAction: "submit",
				status: 500,
			}),
		);
	});
});
