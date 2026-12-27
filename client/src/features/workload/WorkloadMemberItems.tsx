import { useEffect, useState } from "react";
import { Link } from "react-router";
import { formatDueDate } from "../../shared/boardViewUtils";
import { taskPath, useTaskLink } from "../../shared/taskLink";
import { useBoard } from "../board";
import { workloadApi } from "./workloadApi";
import { NO_PROJECT_LABEL } from "./workloadLabels";
import type { WorkloadItem } from "./workloadTypes";

type LoadState =
	| { status: "loading" }
	| { status: "error" }
	| { status: "ready"; items: WorkloadItem[] };

interface Props {
	/** Panel id, referenced by the row's disclosure button. */
	id: string;
	workspaceId: number;
	userId: number;
}

/** One member's open items. Mounted only while expanded; follows saved work. */
export function WorkloadMemberItems({ id, workspaceId, userId }: Props) {
	const [state, setState] = useState<LoadState>({ status: "loading" });
	const { refreshTick } = useBoard();

	// biome-ignore lint/correctness/useExhaustiveDependencies: a Board refresh reloads the items.
	useEffect(() => {
		let ignore = false;
		workloadApi
			.listMemberItems(workspaceId, userId)
			.then(({ items }) => {
				if (!ignore) setState({ status: "ready", items });
			})
			.catch(() => {
				if (ignore) return;
				// A failed reload keeps what is shown.
				setState((shown) =>
					shown.status === "ready" ? shown : { status: "error" },
				);
			});
		return () => {
			ignore = true;
		};
	}, [workspaceId, userId, refreshTick]);

	return (
		<div
			id={id}
			className="col-span-full mt-2 rounded-md bg-neutral-50 px-3 py-2"
		>
			{state.status === "loading" && (
				<p role="status" className="text-sm text-neutral-600">
					Loading items...
				</p>
			)}
			{state.status === "error" && (
				<p role="alert" className="text-sm text-neutral-700">
					Couldn't load these items. Collapse and expand to try again.
				</p>
			)}
			{state.status === "ready" && state.items.length === 0 && (
				<p className="text-sm text-neutral-600">No open items</p>
			)}
			{state.status === "ready" && state.items.length > 0 && (
				<ul className="divide-y divide-neutral-200">
					{state.items.map((item) => (
						<WorkloadItemRow key={item.id} item={item} />
					))}
				</ul>
			)}
		</div>
	);
}

export function WorkloadItemRow({ item }: { item: WorkloadItem }) {
	const taskLink = useTaskLink();
	return (
		<li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5 text-sm">
			<span className="shrink-0 text-xs tabular-nums text-neutral-600">
				{item.key}
			</span>
			<Link
				{...taskLink(taskPath(item.key))}
				className="inline-flex min-w-0 flex-1 basis-48 items-center rounded-sm font-medium text-neutral-900 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 any-pointer-coarse:min-h-11"
			>
				<span className="line-clamp-2 break-words sm:line-clamp-1">
					{item.title}
				</span>
			</Link>
			<span className="flex flex-wrap items-center gap-x-3 wrap-anywhere text-xs text-neutral-600">
				<span>{item.projectName ?? NO_PROJECT_LABEL}</span>
				<span
					className={
						item.status.inProgress ? "font-medium text-neutral-800" : ""
					}
				>
					{item.status.name}
				</span>
				{item.priority && <span>{item.priority}</span>}
				{item.dueDate && <span>{formatDueDate(item.dueDate)}</span>}
			</span>
		</li>
	);
}
