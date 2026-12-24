import type { ProjectMove } from "./workItemPrompts";

type TaskRef = { key: string | null; title: string };

const label = ({ key, title }: TaskRef) => (key ? `${key} ${title}` : title);

export function moveTitle({ task, from, to }: ProjectMove): string {
	const name = task.key ?? "this task";
	return to
		? `Move ${name} to ${to.name}?`
		: `Take ${name} out of ${from.name}?`;
}

/** The links that end with the move, as [what, which]. */
function lostLinks({ epic, phase, sprint, dependencies }: ProjectMove) {
	return [
		...(epic ? [["Epic:", label(epic)]] : []),
		...(phase ? [["Phase:", phase.name]] : []),
		...(sprint ? [["Sprint:", sprint.name]] : []),
		...dependencies.map((task) => [
			task.direction === "blocks" ? "Blocks:" : "Blocked by:",
			label(task),
		]),
	];
}

function Lines({ title, rows }: { title: string; rows: string[][] }) {
	if (rows.length === 0) return null;
	return (
		<div className="mt-3 first:mt-0">
			<p className="text-muted text-sm">{title}:</p>
			<ul aria-label={title} className="mt-1 space-y-1 text-sm">
				{rows.map(([what, which]) => (
					<li key={`${what} ${which}`} className="break-words">
						<span className="text-muted">{what}</span> {which}
					</li>
				))}
			</ul>
		</div>
	);
}

/** What a move takes along and what it removes (#478). */
export function MoveTaskText({ move }: { move: ProjectMove }) {
	const { task, from, column, subtasks } = move;
	const lost = lostLinks(move);
	const count = subtasks.length;
	return (
		<>
			<p className="mt-3 break-words text-sm">{task.title}</p>
			<p className="mt-1 break-words text-muted text-sm">
				{column ? `Column: ${column.name}` : "No column"} (stays the same)
			</p>
			{count + lost.length === 0 ? (
				<p className="mt-2 text-muted text-sm">Nothing else changes.</p>
			) : (
				<section
					aria-label="What changes"
					tabIndex={0}
					className="mt-3 max-h-64 overflow-y-auto rounded-md focus-visible:outline-2 focus-visible:outline-focus"
				>
					<Lines
						title={
							count === 1
								? "1 Subtask moves with it"
								: `${count} Subtasks move with it`
						}
						rows={subtasks.map(({ key, title }) => [key ?? "", title])}
					/>
					<Lines title={`It loses these links to ${from.name}`} rows={lost} />
				</section>
			)}
		</>
	);
}
