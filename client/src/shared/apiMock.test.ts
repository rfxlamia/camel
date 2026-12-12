import { describe, expect, it } from "vitest";
import { apiMock, apiModuleMock, resetApiMock } from "./apiMock.test-support";
import { ApiError } from "./apiRequest";

describe("apiMock", () => {
	it("returns one stable fn per method and distinct fns across methods", () => {
		expect(apiMock.listWorkItems).toBe(apiMock.listWorkItems);
		expect(apiMock.listWorkItems).not.toBe(apiMock.createWorkItem);
	});

	it("returns undefined from an unstubbed method", () => {
		expect(apiMock.listTrackerProjects(1)).toBeUndefined();
	});

	it("supports stubbing like any vi.fn", async () => {
		apiMock.listWorkItems.mockResolvedValue([{ id: 1 }]);
		await expect(apiMock.listWorkItems(1)).resolves.toEqual([{ id: 1 }]);
		expect(apiMock.listWorkItems).toHaveBeenCalledWith(1);
	});

	it("resetApiMock clears calls and implementations", () => {
		apiMock.getWorkspaceMembers.mockReturnValue("stubbed");
		apiMock.getWorkspaceMembers(1);
		resetApiMock();
		expect(apiMock.getWorkspaceMembers).not.toHaveBeenCalled();
		expect(apiMock.getWorkspaceMembers(1)).toBeUndefined();
	});

	it("is not a thenable and ignores symbol and non-method keys", () => {
		const raw = apiMock as unknown as Record<string | symbol, unknown>;
		expect(raw.then).toBeUndefined();
		expect(raw.toJSON).toBeUndefined();
		expect(raw.asymmetricMatch).toBeUndefined();
		expect(raw.$$typeof).toBeUndefined();
		expect(raw[Symbol.iterator]).toBeUndefined();
	});
});

describe("apiMock namespaces", () => {
	it("returns stable namespace objects with stable member fns", () => {
		expect(apiMock.focus).toBe(apiMock.focus);
		expect(apiMock.focus.getConfig).toBe(apiMock.focus.getConfig);
		expect(apiMock.focus.getConfig).not.toBe(apiMock.ticketIntake.getConfig);
		expect(apiMock.chat.listThreads).toBeTypeOf("function");
	});

	it("stubs and resets namespace members without changing identity", async () => {
		const getConfig = apiMock.focus.getConfig;
		getConfig.mockResolvedValue({ enabled: true });
		await expect(apiMock.focus.getConfig()).resolves.toEqual({
			enabled: true,
		});
		resetApiMock();
		expect(apiMock.focus.getConfig).toBe(getConfig);
		expect(getConfig).not.toHaveBeenCalled();
		expect(getConfig()).toBeUndefined();
	});
});

describe("apiModuleMock", () => {
	it("exposes the singleton api mock and the real ApiError", () => {
		const mod = apiModuleMock();
		expect(mod.api).toBe(apiMock);
		const err = new mod.ApiError("conflict", 409, "version_conflict");
		expect(err).toBeInstanceOf(ApiError);
		expect(err.status).toBe(409);
		expect(err.code).toBe("version_conflict");
	});
});
