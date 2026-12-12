import type { ColumnType } from "kysely";
import type { Generated, Timestamp } from "./types.js";

/** pg returns BIGINT as a string. */
type BigIntId = ColumnType<string, string | number, string | number>;

/** GitHub issue sync tables (#269). */
export interface GithubRepoConnections {
	connected_by: number;
	created_at: Generated<Timestamp>;
	id: Generated<number>;
	repo_full_name: string;
	repo_id: BigIntId;
	workspace_id: number;
}

export interface GithubIssueCards {
	card_id: number;
	connection_id: number;
	issue_number: number;
}

export interface GithubWebhookDeliveries {
	delivery_id: string;
	event: string;
	received_at: Generated<Timestamp>;
}

export interface GithubTables {
	github_issue_cards: GithubIssueCards;
	github_repo_connections: GithubRepoConnections;
	github_webhook_deliveries: GithubWebhookDeliveries;
}
