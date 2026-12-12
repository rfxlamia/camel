import { describe, expect, it } from "vitest";
import {
	canEditWorkspaceSettings,
	getWorkspaceDangerZoneState,
	validateBoardName,
	validateInProgressLimit,
	validateUnsavedChanges,
	validateWorkspaceName,
} from "./settingsValidation";

describe("validateBoardName (client)", () => {
	it("rejects empty string", () => {
		expect(validateBoardName("")).toEqual({
			valid: false,
			error: "Name is required",
		});
	});

	it("rejects whitespace-only string", () => {
		expect(validateBoardName("   ")).toEqual({
			valid: false,
			error: "Name is required",
		});
	});

	it("rejects name over 15 characters", () => {
		expect(validateBoardName("Super Long Board Name")).toEqual({
			valid: false,
			error: "Max 15 characters",
		});
	});

	it("accepts valid name and trims whitespace", () => {
		expect(validateBoardName("  Dev Team  ")).toEqual({
			valid: true,
			trimmed: "Dev Team",
		});
	});

	it("accepts single character", () => {
		expect(validateBoardName("A")).toEqual({ valid: true, trimmed: "A" });
	});

	it("accepts exactly 15 characters", () => {
		const name = "A".repeat(15);
		expect(validateBoardName(name)).toEqual({ valid: true, trimmed: name });
	});

	it("rejects 16 characters", () => {
		const name = "A".repeat(16);
		expect(validateBoardName(name)).toEqual({
			valid: false,
			error: "Max 15 characters",
		});
	});
});

describe("validateWorkspaceName (client)", () => {
	it("rejects empty string", () => {
		expect(validateWorkspaceName("")).toEqual({
			valid: false,
			error: "Name is required",
		});
	});

	it("rejects name over 100 characters", () => {
		expect(validateWorkspaceName("A".repeat(101))).toEqual({
			valid: false,
			error: "Max 100 characters",
		});
	});

	it("accepts valid name and trims whitespace", () => {
		expect(validateWorkspaceName("  Team Alpha  ")).toEqual({
			valid: true,
			trimmed: "Team Alpha",
		});
	});
});

describe("validateUnsavedChanges", () => {
	it("detects changes", () => {
		expect(validateUnsavedChanges("Camel", "Dev Team")).toBe(true);
	});

	it("ignores whitespace-only changes", () => {
		expect(validateUnsavedChanges("Camel", "  Camel  ")).toBe(false);
	});

	it("detects actual content change", () => {
		expect(validateUnsavedChanges("Camel", "New Name")).toBe(true);
	});

	it("no change returns false", () => {
		expect(validateUnsavedChanges("Camel", "Camel")).toBe(false);
	});
});

describe("workspace settings validation state", () => {
	it("allows owner/admin edits and blocks member edits", () => {
		expect(canEditWorkspaceSettings("owner")).toBe(true);
		expect(canEditWorkspaceSettings("admin")).toBe(true);
		expect(canEditWorkspaceSettings("member")).toBe(false);
	});

	it("uses workspace delete danger state instead of reset app", () => {
		expect(
			getWorkspaceDangerZoneState({
				role: "owner",
				memberCount: 1,
				isPersonal: false,
			}),
		).toEqual({ canDelete: true, reason: null, resetAppVisible: false });
		expect(
			getWorkspaceDangerZoneState({
				role: "owner",
				memberCount: 1,
				isPersonal: true,
			}),
		).toMatchObject({ canDelete: false, resetAppVisible: false });
	});
});

describe("validateInProgressLimit", () => {
	const ERROR = "Enter a whole number from 1 to 999";

	it("accepts 1 to 999 and trims surrounding spaces", () => {
		expect(validateInProgressLimit("1")).toEqual({ valid: true, value: 1 });
		expect(validateInProgressLimit("999")).toEqual({ valid: true, value: 999 });
		expect(validateInProgressLimit("  5 ")).toEqual({ valid: true, value: 5 });
	});

	it.each([
		"",
		"0",
		"05",
		"1000",
		"1.5",
		"1e2",
		"-1",
		"+5",
		"abc",
	])("rejects %j like the server does", (input) => {
		expect(validateInProgressLimit(input)).toEqual({
			valid: false,
			error: ERROR,
		});
	});
});
