import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { taskPath, useTaskLink } from "../../shared/taskLink";
import { UserAvatar } from "../../shared/UserAvatar";
import { formatRelativeTime } from "../../types";
import type { ProjectActivityEvent } from "./projectActivityApi";
import { activityTarget, projectActivityText } from "./projectActivityText";
import type { WorkItem } from "./trackerTypes";

interface Props {
	workspaceId: number | null;
	projectId: number;
	avatarIds?: ReadonlyMap<string, number>;
	items?: Pick<WorkItem, "id" | "key">[];
}

function TaskLink({ taskKey, title }: { taskKey: string; title: string }) {
	const link = useTaskLink();
	return (
		<Link
			{...link(taskPath(taskKey))}
			className="font-medium text-content hover:text-primary-700 hover:underline focus-visible:outline-focus"
		>
			{title}
		</Link>
	);
}

/**
 * Stored activity for one project, newest first. A late answer for another
 * project is dropped. This screen does not recompute sprint figures.
 */
export function ProjectActivity({
	workspaceId,
	projectId,
	avatarIds,
	items = [],
}: Props) {
	const [expanded, setExpanded] = useState(false);
	const [events, setEvents] = useState<ProjectActivityEvent[] | null>(null);
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		if (typeof workspaceId !== "number") {
			setEvents(null);
			setFailed(false);
			return;
		}
		let newest = true;
		setExpanded(false);
		setEvents(null);
		setFailed(false);
		const run = async () => {
			try {
				const answer = await api.getProjectActivity(workspaceId, projectId);
				if (!newest) return;
				setEvents(answer.events);
				setFailed(false);
			} catch {
				if (!newest) return;
				setFailed(true);
			}
		};
		void run();
		return () => {
			newest = false;
		};
	}, [workspaceId, projectId]);

	if (events === null) {
		return failed ? (
			<p className="text-muted text-sm">Couldn't load activity.</p>
		) : null;
	}

	const visible = expanded ? events : events.slice(0, 5);
	return (
		<section
			aria-label="Activity"
			className="space-y-3 border-t border-neutral-200 pt-5"
		>
			<h2 className="font-semibold text-content">Recent activity</h2>
			{!events.length ? (
				<p className="text-muted text-sm">No activity yet.</p>
			) : (
				<ol>
					{visible.map((event) => {
						const actor =
							event.actor?.displayName?.trim() ||
							event.actor?.username ||
							"Someone";
						const taskKey =
							event.cardTitle &&
							items.find((item) => item.id === event.cardId)?.key;
						const moved =
							event.type === "move" && event.fromColumn !== event.toColumn;
						const target = activityTarget(event);
						return (
							<li key={event.id} className="group flex min-w-0 gap-3 text-sm">
								<div className="flex flex-col items-center gap-1">
									<UserAvatar
										userId={
											event.actor
												? (avatarIds?.get(event.actor.username) ?? null)
												: null
										}
										name={actor}
										size={28}
									/>
									<span className="mb-1 w-px flex-1 bg-neutral-200 group-last:hidden" />
								</div>
								<p className="min-w-0 flex-1 pb-4 leading-[1.5] text-neutral-700 wrap-anywhere group-last:pb-0">
									<span className="font-medium text-content">{actor}</span>{" "}
									{projectActivityText(event)}
									{target && (
										<>
											{" "}
											{taskKey ? (
												<TaskLink taskKey={taskKey} title={target} />
											) : (
												<span className="text-content">{target}</span>
											)}
										</>
									)}
									{moved && event.fromColumn && ` from ${event.fromColumn}`}
									{moved && event.toColumn && ` to ${event.toColumn}`}
									{event.type === "create" &&
										event.toColumn &&
										` in ${event.toColumn}`}{" "}
									<time
										dateTime={event.createdAt}
										title={new Date(event.createdAt).toLocaleString()}
										className="block text-[0.8125rem] leading-5 text-neutral-600"
									>
										{formatRelativeTime(event.createdAt)}
									</time>
								</p>
							</li>
						);
					})}
				</ol>
			)}
			{events.length > 5 && (
				<button
					type="button"
					aria-expanded={expanded}
					onClick={() => setExpanded(!expanded)}
					className="ml-10 py-1 text-sm font-medium text-primary-700 hover:underline"
				>
					{expanded ? "Show less" : `Show more (${events.length - 5})`}
				</button>
			)}
		</section>
	);
}
