// #557: what is in a workspace's Trash, and restoring it. It does not know what
// holds it.
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { ApiError } from "../../shared/apiRequest";
import { TrashedProjects } from "./TrashedProjects";
import { type Choice, TrashSearch } from "./TrashSearch";
import { deletedLine, trashRowButton as rowButton } from "./trashRow";
import type { Restored, TrashEntry, TrashedProject } from "./trashTypes";
import { TRASH_PAGE_SIZE } from "./trashTypes";

const TYPES = { task: "Task", subtask: "Subtask", epic: "Epic" };

type Outcome = { role: "status" | "alert"; lines: string[] };

const restoredLine = ({ restored, count }: Restored) =>
	count === 1
		? `${restored[0]?.key} was restored.`
		: `${count} items were restored.`;

const isNameTaken = (err: unknown): err is ApiError =>
	err instanceof ApiError && err.code === "name_taken";

const outcomeOf = (err: unknown): Outcome => {
	if (err instanceof ApiError && err.code === "change_declined") {
		return { role: "status", lines: [err.message] };
	}
	const line =
		err instanceof ApiError && err.status === 404 && err.message === "Not found"
			? "This is no longer in Trash."
			: err instanceof Error
				? err.message
				: "Couldn't restore this.";
	return { role: "alert", lines: [line] };
};

/** Newest first, as listed; what was deleted together stays together. */
function groupsOf(entries: TrashEntry[]) {
	const groups = new Map<string, TrashEntry[]>();
	for (const entry of entries) {
		const group = groups.get(entry.group);
		if (group) group.push(entry);
		else groups.set(entry.group, [entry]);
	}
	return [...groups];
}

export function TrashList({ workspaceId }: { workspaceId: number }) {
	const [choice, choose] = useState<Choice | "search" | null>(null);
	const [reset, setReset] = useState(0);
	const [entries, setEntries] = useState<TrashEntry[] | null>(null);
	const [projects, setProjects] = useState<TrashedProject[]>([]);
	const [failed, setFailed] = useState<number | null>(null);
	const [offset, setOffset] = useState(0);
	const [more, setMore] = useState(false);
	const [busy, setBusy] = useState(false);
	const [outcome, setOutcome] = useState<Outcome | null>(null);
	const [settled, setSettled] = useState(0);
	const sending = useRef(false);
	const headingRef = useRef<HTMLHeadingElement>(null);

	const load = useCallback(
		async (target = 0) => {
			setFailed(null);
			try {
				const trash = await api.listTrash(workspaceId, target);
				setOffset(target);
				setMore(!!trash.hasMore);
				setEntries(trash.entries);
				// A server from before #564 does not list them.
				setProjects(trash.projects ?? []);
			} catch {
				setFailed(target);
			}
		},
		[workspaceId],
	);

	const navigate = async (target: number) => {
		if (sending.current) return;
		sending.current = true;
		setBusy(true);
		setOutcome(null);
		await load(target);
		sending.current = false;
		setBusy(false);
		headingRef.current?.focus();
	};
	useEffect(() => {
		void load();
	}, [load]);

	// The pressed button can be gone; focus must not fall out of the popover.
	useEffect(() => {
		if (settled && document.activeElement === document.body) {
			headingRef.current?.focus();
		}
	}, [settled]);

	/** Sends one restore at a time; resolves to what stopped it. */
	const run = async (send: () => Promise<string[]>): Promise<unknown> => {
		if (sending.current) return null;
		sending.current = true;
		setBusy(true);
		setOutcome(null);
		let failure: unknown = null;
		try {
			setOutcome({ role: "status", lines: await send() });
		} catch (err) {
			failure = err;
			// The row of the project says this itself.
			if (!isNameTaken(err)) setOutcome(outcomeOf(err));
		}
		const missing = failure instanceof ApiError && failure.status === 404;
		if (missing) {
			setEntries(null);
			setProjects([]);
			setOffset(0);
			setMore(false);
		}
		if (failure === null || missing) {
			choose(null);
			setReset((n) => n + 1);
		}
		if (!(failure instanceof ApiError && failure.code === "change_declined"))
			await load();
		sending.current = false;
		setBusy(false);
		setSettled((n) => n + 1);
		return failure;
	};

	const restore = (key: string, group: boolean) =>
		run(async () => {
			const result = await api.restoreFromTrash(
				workspaceId,
				key,
				group ? { group } : {},
			);
			return [restoredLine(result), ...result.notes];
		});

	const restoreProject = async (id: number, name?: string) => {
		const failure = await run(async () => {
			const { project, count, notes } = await api.restoreProjectFromTrash(
				workspaceId,
				id,
				name === undefined ? {} : { name },
			);
			const items = count === 1 ? "1 item" : `${count} items`;
			return [
				`${project.name} was restored${count > 0 ? ` with ${items}` : ""}.`,
				...notes,
			];
		});
		return isNameTaken(failure) ? failure.message : null;
	};

	return (
		<section aria-label="Deleted work" className="text-content">
			<h2
				ref={headingRef}
				tabIndex={-1}
				className="font-semibold text-base focus-visible:outline-2 focus-visible:outline-focus"
			>
				Trash
			</h2>
			<p className="text-muted text-xs">Deleted work stays here for 30 days.</p>
			<TrashSearch
				key={reset}
				workspaceId={workspaceId}
				busy={busy}
				choose={choose}
			/>
			{outcome && (
				<div
					role={outcome.role}
					className={`mt-2 space-y-1 text-sm ${outcome.role === "alert" ? "text-error-900" : ""}`}
				>
					{outcome.lines.map((line) => (
						<p key={line} className="break-words">
							{line}
						</p>
					))}
				</div>
			)}
			{choice === null && failed !== null && (
				<div role="alert" className="mt-3 flex items-center gap-2 text-sm">
					<p className="text-error-900">Couldn't load Trash.</p>
					<button
						type="button"
						onClick={() => navigate(failed)}
						className={rowButton}
					>
						Try again
					</button>
				</div>
			)}
			{choice === null && failed === null && entries === null && (
				<p role="status" className="mt-3 text-muted text-sm">
					Loading Trash…
				</p>
			)}
			{choice === null &&
				offset === 0 &&
				entries?.length === 0 &&
				projects.length === 0 && (
					<p className="mt-3 text-sm">Trash is empty.</p>
				)}
			<TrashedProjects
				projects={
					choice === null
						? projects
						: choice !== "search" && "name" in choice
							? [choice]
							: []
				}
				busy={busy}
				onRestore={restoreProject}
			/>
			{groupsOf(
				choice === null
					? (entries ?? [])
					: choice !== "search" && "kind" in choice
						? [choice]
						: [],
			).map(([group, items]) => (
				<div key={group} className="mt-3 border-line border-t pt-2">
					{(items[0]!.groupSize ?? items.length) > 1 && (
						<div className="flex items-center justify-between gap-2">
							<p className="text-muted text-xs">
								{items[0]!.groupSize ?? items.length} items deleted together
							</p>
							<button
								type="button"
								aria-disabled={busy}
								onClick={() => restore(items[0]!.key, true)}
								className={rowButton}
							>
								Restore all
							</button>
						</div>
					)}
					<ul className="divide-y divide-line">
						{items.map((entry) => (
							<li key={entry.id} className="flex items-start gap-2 py-2">
								<div className="min-w-0 flex-1">
									<p className="break-words text-sm">
										<span className="text-muted">
											{TYPES[entry.type]} {entry.key}
										</span>{" "}
										{entry.title}
									</p>
									<p className="text-muted text-xs">{deletedLine(entry)}</p>
									{entry.filesMayBeGone && (
										<p className="text-warning-900 text-xs">
											Attachments may be gone
										</p>
									)}
								</div>
								<button
									type="button"
									aria-label={`Restore ${entry.key}`}
									aria-disabled={busy}
									onClick={() => restore(entry.key, false)}
									className={rowButton}
								>
									Restore
								</button>
							</li>
						))}
					</ul>
				</div>
			))}
			{choice === null && (offset > 0 || more) && (
				<div className="mt-3 flex justify-between">
					<button
						type="button"
						className={rowButton}
						disabled={busy || !offset}
						onClick={() => navigate(offset - TRASH_PAGE_SIZE)}
					>
						Previous
					</button>
					<button
						type="button"
						className={rowButton}
						disabled={busy || !more}
						onClick={() => navigate(offset + TRASH_PAGE_SIZE)}
					>
						Next
					</button>
				</div>
			)}
		</section>
	);
}
