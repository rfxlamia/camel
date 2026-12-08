/** A workspace member that can be @mentioned. `WorkspaceMember` fits. */
export interface MentionCandidate {
	userId: number;
	username: string;
	displayName: string;
}

export interface ActiveMention {
	/** Index of the `@`. */
	start: number;
	query: string;
}

// Same token rule as the server's parseMentions, allowing an empty name
// while the user is still typing.
const TOKEN_BEFORE_CARET = /(^|[^\w@])@([A-Za-z0-9_]*)$/;

/** The `@name` being typed right before the caret, if any. */
export function activeMention(
	text: string,
	caret: number,
): ActiveMention | null {
	const match = TOKEN_BEFORE_CARET.exec(text.slice(0, caret));
	if (!match) return null;
	const query = match[2];
	return { start: caret - query.length - 1, query };
}

/** Members whose username starts with, or display name contains, the query. */
export function matchMembers<T extends MentionCandidate>(
	members: T[],
	query: string,
	limit = 5,
): T[] {
	const q = query.toLowerCase();
	const byUsername = members.filter((m) =>
		m.username.toLowerCase().startsWith(q),
	);
	const byName = members.filter(
		(m) => !byUsername.includes(m) && m.displayName.toLowerCase().includes(q),
	);
	return [...byUsername, ...byName].slice(0, limit);
}

/** Replace the `@query` token with `@username ` and put the caret after it. */
export function insertMention(
	text: string,
	mention: ActiveMention,
	username: string,
): { text: string; caret: number } {
	const end = mention.start + 1 + mention.query.length;
	const inserted = `@${username} `;
	return {
		text: text.slice(0, mention.start) + inserted + text.slice(end),
		caret: mention.start + inserted.length,
	};
}
