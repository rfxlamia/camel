// #602: the text and state of one Epic while someone edits them in place.
import { useEffect, useState, useSyncExternalStore } from "react";
import {
	failureStatus,
	isVersionConflict,
	versionedSaveError,
} from "./projectSaveError";
import type { TrackerEpic } from "./trackerTypes";

type EpicFields = Pick<
	TrackerEpic,
	"title" | "description" | "state" | "startDate" | "targetDate"
>;
type Field = keyof EpicFields;
export type EpicChanges = Partial<EpicFields> & {
	/** Why the Epic is Done with Tasks still open; only with `state: "done"`. */
	reason?: string;
};
export type SaveEpic = (
	changes: EpicChanges,
	version: number,
) => Promise<TrackerEpic>;

const TEXT: Field[] = ["title", "description", "startDate", "targetDate"];
const FAILED = "Couldn't save your changes.";
const CONFLICT =
	"Someone else changed this epic first. Check it, then try again.";

/** `seen` is the server's value the draft was typed over. */
type Edits = { [F in Field]?: { draft: EpicFields[F]; seen: EpicFields[F] } };

/**
 * Keeps only the fields someone touched, so the others always show the newest
 * Epic and are never sent. Saves run one after the other, each on the version
 * the one before it returned.
 */
function createEpicDraft(epic: TrackerEpic, send: SaveEpic) {
	let latest = epic;
	const edits: Edits = {};
	let saving = false;
	/** Nothing is sent after a conflict until the person says so. */
	let paused = false;
	let error: string | null = null;
	let titleMissing = false;
	/** The shown reason is of a refused state, whose edit is gone. */
	let refused = false;
	let refusals = 0;
	/** How many times the server refused Done; a reason may be what it wants. */
	let refusedDone = 0;
	/** Typed for a completion that is not saved yet. */
	let reason = "";
	let chain: Promise<void> = Promise.resolve();
	const listeners = new Set<() => void>();

	const touched = () => Object.keys(edits) as Field[];
	/** A date is `null` when empty, so it never needs trimming. */
	const shown = <F extends Field>(field: F): EpicFields[F] =>
		(edits[field] ? edits[field].draft : latest[field]) as EpicFields[F];
	const read = () => ({
		values: {
			title: edits.title?.draft ?? latest.title,
			description: edits.description?.draft ?? latest.description,
			state: edits.state?.draft ?? latest.state,
			startDate: shown("startDate"),
			targetDate: shown("targetDate"),
		} satisfies EpicFields,
		saving,
		reason,
		refusedDone,
		unsaved: touched().length > 0,
		error,
		titleMissing,
	});
	let snapshot = read();
	const emit = () => {
		snapshot = read();
		for (const listener of listeners) listener();
	};

	const pause = () => {
		paused = true;
		error = CONFLICT;
	};

	/** Sends the touched fields among `fields`; false when it did not work. */
	const step = async (fields: Field[]): Promise<boolean> => {
		const sent: EpicChanges = {};
		for (const field of fields) {
			const edit = edits[field];
			if (!edit) continue;
			if (field === "title" && String(edit.draft).trim() === "") {
				titleMissing = true;
				continue;
			}
			if (edit.seen !== latest[field]) {
				pause();
				return false;
			}
			Object.assign(sent, { [field]: edit.draft });
		}
		if (Object.keys(sent).length === 0) return true;
		if (sent.state === "done" && reason.trim() !== "") {
			sent.reason = reason.trim();
		}
		saving = true;
		error = null;
		refused = false;
		emit();
		try {
			const answer = await send(sent, latest.version);
			for (const field of Object.keys(sent) as Field[]) {
				const edit = edits[field];
				if (!edit) continue;
				if (edit.draft === sent[field]) delete edits[field];
				else Object.assign(edit, { seen: answer[field] });
			}
			if (answer.version >= latest.version) latest = answer;
			if (sent.state === "done") reason = "";
			return true;
		} catch (err) {
			if (isVersionConflict(err)) {
				pause();
				return false;
			}
			error = versionedSaveError(err, FAILED, CONFLICT);
			const status = failureStatus(err);
			if (sent.state && status >= 400 && status < 500) {
				if (sent.state === "done") refusedDone++;
				delete edits.state;
				refused = true;
				refusals++;
			}
			return false;
		} finally {
			saving = false;
		}
	};

	const run = async () => {
		for (const field of touched()) {
			const draft = edits[field]?.draft;
			if (
				(typeof draft === "string" ? draft.trim() : draft) === latest[field]
			) {
				delete edits[field];
			}
		}
		if (touched().length === 0) {
			// The reason of a refused state stays to be read.
			if (!refused) error = null;
			paused = false;
		}
		if (!paused && (await step(TEXT))) await step(["state"]);
		emit();
	};

	const commit = () => {
		chain = chain.then(run);
		return chain;
	};

	return {
		subscribe: (listener: () => void) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		getSnapshot: () => snapshot,
		/** Takes over a newer Epic from the page. */
		receive: (next: TrackerEpic) => {
			if (next.version <= latest.version) return;
			latest = next;
			emit();
		},
		edit: <F extends Field>(field: F, draft: EpicFields[F]) => {
			const seen = edits[field]?.seen ?? latest[field];
			Object.assign(edits, { [field]: { draft, seen } });
			if (field === "title") titleMissing = false;
			emit();
		},
		/** Saves what was edited, after any save that is still running. */
		commit,
		/** The same; answers whether everything is stored now. */
		flush: async () => {
			const before = refusals;
			await commit();
			return touched().length === 0 && refusals === before && reason === "";
		},
		/** Saves the drafts on top of the version that is shown now. */
		retry: () => {
			paused = false;
			for (const field of touched()) {
				Object.assign(edits[field]!, { seen: latest[field] });
			}
			return commit();
		},
		/** The reason for a completion with open Tasks; sent with Done. */
		setReason: (text: string) => {
			reason = text;
			emit();
		},
		discard: () => {
			reason = "";
			for (const field of touched()) delete edits[field];
			paused = false;
			error = null;
			refused = false;
			titleMissing = false;
			emit();
		},
		/** The newest Epic known, also before the page has it. */
		latest: () => latest,
		/** Read at once, before React has rendered again. */
		isUnsaved: () => saving || touched().length > 0 || reason !== "",
	};
}

/** Edits one Epic in place. Render it under a `key` of the Epic's id. */
export function useEpicDraft(epic: TrackerEpic, save: SaveEpic) {
	const [draft] = useState(() => {
		const current = { save };
		return {
			...createEpicDraft(epic, (changes, version) =>
				current.save(changes, version),
			),
			current,
		};
	});
	useEffect(() => {
		draft.current.save = save;
	}, [draft, save]);
	useEffect(() => draft.receive(epic), [draft, epic]);
	const shown = useSyncExternalStore(draft.subscribe, draft.getSnapshot);
	const { edit, commit, flush, retry, discard, latest, isUnsaved, setReason } =
		draft;
	return {
		...shown,
		edit,
		commit,
		flush,
		retry,
		discard,
		latest,
		isUnsaved,
		setReason,
	};
}
