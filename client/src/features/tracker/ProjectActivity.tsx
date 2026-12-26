import { useEffect, useState } from "react";
import { api } from "../../api";
import { formatRelativeTime } from "../../types";
import type { ProjectActivityEvent } from "./projectActivityApi";

interface Props {
	workspaceId: number | null;
	projectId: number;
}

/**
 * Stored activity for one project, newest first. A late answer for another
 * project is dropped. This screen does not recompute sprint figures.
 */
export function ProjectActivity({ workspaceId, projectId }: Props) {
	const [events, setEvents] = useState<ProjectActivityEvent[] | null>(null);
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		if (typeof workspaceId !== "number") {
			setEvents(null);
			setFailed(false);
			return;
		}
		let newest = true;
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

	return (
		<section aria-label="Activity" className="flex flex-col gap-2">
			<h2 className="font-medium text-content text-sm">Activity</h2>
			{events.length === 0 ? (
				<p className="text-muted text-sm">No activity yet.</p>
			) : (
				<ul className="flex flex-col gap-2">
					{events.map((event) => (
						<li key={event.id} className="text-content text-sm">
							{event.actor ? (
								<span className="font-medium">{event.actor.displayName}</span>
							) : null}
							{event.actor ? " " : null}
							<span>{event.cardTitle ?? event.type}</span>
							<time dateTime={event.createdAt} className="text-muted">
								{" "}
								{formatRelativeTime(event.createdAt)}
							</time>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
