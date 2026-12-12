import { z } from "zod";
import { MAX_LENGTHS } from "../../validators/input-length.js";

// github_issue_cards.issue_number is a Postgres INTEGER.
const MAX_ISSUE_NUMBER = 2_147_483_647;

const issuesPayloadSchema = z.object({
	action: z.string(),
	issue: z.object({
		number: z.number().int().positive().max(MAX_ISSUE_NUMBER),
		created_at: z.string().optional(),
		title: z.string(),
		body: z.string().nullable().optional(),
		html_url: z.string().url(),
	}),
	repository: z.object({ id: z.number().int().positive() }),
});

export type GithubIssue = {
	number: number;
	title: string;
	body: string | null;
	htmlUrl: string;
	/** When GitHub created the issue; null when missing or unreadable. */
	createdAt: Date | null;
};

export type IssuesPayload = {
	action: string;
	issue: GithubIssue;
	repositoryId: number;
};

/** The fields of an `issues` webhook a card needs; anything else → null. */
export function parseIssuesPayload(payload: unknown): IssuesPayload | null {
	const parsed = issuesPayloadSchema.safeParse(payload);
	if (!parsed.success) return null;
	const { action, issue, repository } = parsed.data;
	const createdAt = issue.created_at ? new Date(issue.created_at) : null;
	return {
		action,
		issue: {
			number: issue.number,
			title: issue.title,
			body: issue.body ?? null,
			htmlUrl: issue.html_url,
			createdAt:
				createdAt && !Number.isNaN(createdAt.getTime()) ? createdAt : null,
		},
		repositoryId: repository.id,
	};
}

const TRUNCATED = "\n\n(truncated)";

/** Card title and description, clamped so the card stays editable. */
export function buildIssueCardText(issue: GithubIssue): {
	title: string;
	description: string;
} {
	const title =
		issue.title.trim().slice(0, MAX_LENGTHS.cardTitle).trim() ||
		`Issue #${issue.number}`;
	const link = `GitHub issue: ${issue.htmlUrl}`;
	const body = issue.body?.trim() ?? "";
	if (!body) return { title, description: link };
	const room = MAX_LENGTHS.cardDescription - link.length - 2;
	const kept =
		body.length <= room
			? body
			: `${body.slice(0, room - TRUNCATED.length)}${TRUNCATED}`;
	return { title, description: `${kept}\n\n${link}` };
}
