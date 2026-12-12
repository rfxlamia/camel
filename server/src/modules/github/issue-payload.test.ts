import { describe, expect, it } from "vitest";
import {
	validateCardDescription,
	validateCardTitle,
} from "../../validators/input-length.js";
import { buildIssueCardText, parseIssuesPayload } from "./issue-payload.js";

const URL = "https://github.com/acme/app/issues/7";

function payload(issue: Record<string, unknown>, action = "opened") {
	return {
		action,
		issue: {
			number: 7,
			title: "Fix login",
			body: "Steps",
			html_url: URL,
			...issue,
		},
		repository: { id: 123456 },
	};
}

describe("parseIssuesPayload", () => {
	it("reads the fields a card needs", () => {
		expect(parseIssuesPayload(payload({}))).toEqual({
			action: "opened",
			issue: {
				number: 7,
				title: "Fix login",
				body: "Steps",
				htmlUrl: URL,
				createdAt: null,
			},
			repositoryId: 123456,
		});
	});

	it("reads when the issue was created, and ignores a bad date", () => {
		expect(
			parseIssuesPayload(payload({ created_at: "2026-12-12T05:58:00Z" }))?.issue
				.createdAt,
		).toEqual(new Date("2026-12-12T05:58:00Z"));
		expect(
			parseIssuesPayload(payload({ created_at: "soon" }))?.issue.createdAt,
		).toBeNull();
	});

	it("accepts a null body", () => {
		expect(parseIssuesPayload(payload({ body: null }))?.issue.body).toBeNull();
	});

	it("ignores an issue number too large for the database", () => {
		expect(parseIssuesPayload(payload({ number: 2_147_483_648 }))).toBeNull();
		expect(
			parseIssuesPayload(payload({ number: 2_147_483_647 }))?.issue.number,
		).toBe(2_147_483_647);
	});

	it("returns null when a required field is missing", () => {
		expect(
			parseIssuesPayload({ action: "opened", issue: { number: 7 } }),
		).toBeNull();
		expect(parseIssuesPayload("nope")).toBeNull();
	});
});

describe("buildIssueCardText", () => {
	const issue = {
		number: 7,
		title: "Fix login",
		body: "Steps",
		htmlUrl: URL,
		createdAt: null,
	};

	it("puts the body first and the issue link last", () => {
		expect(buildIssueCardText(issue)).toEqual({
			title: "Fix login",
			description: `Steps\n\nGitHub issue: ${URL}`,
		});
	});

	it("uses only the link line when the body is empty", () => {
		expect(buildIssueCardText({ ...issue, body: null }).description).toBe(
			`GitHub issue: ${URL}`,
		);
		expect(buildIssueCardText({ ...issue, body: "  " }).description).toBe(
			`GitHub issue: ${URL}`,
		);
	});

	it("names a blank title after the issue number", () => {
		expect(buildIssueCardText({ ...issue, title: "   " }).title).toBe(
			"Issue #7",
		);
	});

	it("clamps long text so the card can still be edited and keeps the link", () => {
		const text = buildIssueCardText({
			...issue,
			title: "t".repeat(300),
			body: "b".repeat(20_000),
		});
		expect(validateCardTitle(text.title).valid).toBe(true);
		expect(validateCardDescription(text.description).valid).toBe(true);
		expect(text.description).toContain("(truncated)");
		expect(text.description.endsWith(`GitHub issue: ${URL}`)).toBe(true);
	});
});
