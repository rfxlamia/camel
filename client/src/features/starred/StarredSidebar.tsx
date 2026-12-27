import { Star } from "lucide-react";
import { Link } from "react-router";
import { sidebarSectionLabelClass } from "../../shared/atomClasses";
import { CountBadge } from "../../shared/CountBadge";
import { useTaskLink } from "../../shared/taskLink";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { useStarred } from "./StarredContext";
import type { StarKind } from "./starredApi";

const REVEAL_ON_HOVER_CLASS =
	"transition-opacity motion-reduce:transition-none [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100";

export function StarButton({
	kind,
	targetId,
	label,
	revealOnHover = false,
	size = "sm",
}: {
	kind: StarKind;
	targetId: number;
	label?: string;
	/** Hide an unstarred star on hover-capable devices until its `group` row is hovered or focused. */
	revealOnHover?: boolean;
	/** `header` matches the 36px icon buttons in the app header. */
	size?: "sm" | "header";
}) {
	const stars = useStarred();
	if (!stars) return null;
	// A board star pins the page the navigation calls Tasks (#479).
	const name = label ?? (kind === "board" ? "Tasks" : kind);
	const selected = stars.items.some(
		(r) => r.kind === kind && r.targetId === targetId,
	);
	return (
		<button
			type="button"
			aria-label={`${selected ? "Unstar" : "Star"} ${name}`}
			aria-pressed={selected}
			disabled={stars.busy}
			onClick={() => void stars.toggle(kind, targetId)}
			className={`rounded-md hover:bg-body/5 focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50 ${
				size === "header"
					? "inline-flex size-9 shrink-0 items-center justify-center focus-visible:outline-offset-2"
					: "p-1.5"
			} ${
				selected ? "text-link" : size === "header" ? "text-label" : "text-muted"
			} ${revealOnHover && !selected ? REVEAL_ON_HOVER_CLASS : ""}`}
		>
			<Star
				size={size === "header" ? 18 : 16}
				aria-hidden
				fill={selected ? "currentColor" : "none"}
			/>
		</button>
	);
}
export function StarredSidebar({ onNavigate }: { onNavigate?: () => void }) {
	const taskLink = useTaskLink();
	const stars = useStarred();
	const { activeWorkspaceId } = useWorkspace();
	if (!stars || activeWorkspaceId == null) return null;
	const count = stars.items.length;
	return (
		<section className="mt-3" aria-label="Starred">
			<div className="flex items-center gap-2 px-2.5 pb-1">
				<h2 className={`flex-1 ${sidebarSectionLabelClass}`}>Starred</h2>
				<CountBadge count={count} label={`${count} starred items`} />
			</div>
			{stars.error && (
				<p role="alert" className="px-2.5 text-xs text-error-900">
					{stars.error}
				</p>
			)}
			{count > 0 ? (
				<ul>
					{stars.items.map((item) => (
						<li
							key={`${item.kind}:${item.targetId}`}
							className="flex items-center"
						>
							<Link
								className="min-w-0 flex-1 truncate rounded-md px-2.5 py-2 text-sm text-label hover:bg-body/5"
								{...taskLink(item.href)}
								onClick={onNavigate}
							>
								{item.title}
							</Link>
							<StarButton kind={item.kind} targetId={item.targetId} />
						</li>
					))}
				</ul>
			) : (
				stars.loaded &&
				!stars.error && (
					<p className="px-2.5 py-1 text-xs text-muted">
						Star Tasks, a project, or a task to pin it here.
					</p>
				)
			)}
		</section>
	);
}
