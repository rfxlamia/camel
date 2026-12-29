// #633: the input and the answers of an Epic update, split from the store.
import type { AuthUser } from "../../auth.js";
import type { ConfirmedAncestors } from "../../lib/ancestor-reopening.js";
import type { ColumnChoices } from "../../lib/column-mapping.js";
import type { EpicState } from "../../lib/epic-state.js";
import type { ReopenRefused } from "../../lib/reopen-ancestor.js";
import type { MappedMoves } from "../board/index.js";
import type { EpicMove } from "./tracker-epic-move.js";
import type { Epic } from "./tracker-epic-serialize.js";
import type { CompletionRefusal } from "./tracker-epic-state.js";

export type EpicUpdateResult =
	| { kind: "not_found" | "conflict" | "bad_project" | "busy" }
	/** The move still has to be confirmed; nothing is written. */
	| { kind: "move"; move: EpicMove }
	| { kind: "refused"; refusal: CompletionRefusal | ReopenRefused["body"] }
	| { kind: "bad_columns"; error: string }
	| { kind: "invalid"; error: string; fieldErrors: Record<string, string> }
	| { kind: "ok"; epic: Epic; changed: boolean; mapped?: MappedMoves };

export type EpicUpdate = {
	actor: AuthUser;
	workspaceId: number;
	epicId: number;
	version: number;
	title?: string;
	description?: string;
	state?: EpicState;
	/** `YYYY-MM-DD`, or `null` to clear; left out keeps the stored date. */
	startDate?: string | null;
	targetDate?: string | null;
	/** Only with `state: "done"`: when it was completed, and why. */
	completedOn?: string;
	reason?: string;
	/** Follow this Epic of the project; `null` is the first place. */
	afterEpicId?: number | null;
	/** Another project takes the Epic's Tasks along (#478). */
	projectId?: number;
	confirmMove?: string;
	moveColumns?: ColumnChoices;
	reopenAncestors?: ConfirmedAncestors;
};
