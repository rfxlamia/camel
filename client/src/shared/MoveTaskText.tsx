import { MoveColumnFields, MoveProjectField } from "./MoveTaskFields";
import type { EpicMove, ProjectMove } from "./workItemPrompts";

type TaskRef = { key: string | null; title: string };

const label = ({ key, title }: TaskRef) => (key ? `${key} ${title}` : title);

export function moveButton(move: ProjectMove | EpicMove): string {
	if ("tasks" in move) return "Move Epic";
	return move.to ? "Move task" : "Take out";
}

export function moveTitle(move: ProjectMove | EpicMove): string {
	if ("tasks" in move)
		return `Move ${move.epic.key ?? "this Epic"} to ${move.to.name}?`;
	const { task, from, to } = move;
	const name = task.key ?? "this task";
	return to
		? `Move ${name} to ${to.name}?`
		: `Take ${name} out of ${from?.name}?`;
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

/** Scrolls when long, so the title and the buttons stay in view. */
function Changes({ children }: { children: React.ReactNode }) {
	return (
		<section
			aria-label="What changes"
			tabIndex={0}
			className="mt-3 max-h-64 overflow-y-auto rounded-md focus-visible:outline-2 focus-visible:outline-focus"
		>
			{children}
		</section>
	);
}

const counted = (count: number, one: string, many: string) =>
	`${count} ${count === 1 ? one : many}`;

function MoveEpicText({
	move,
	chosen,
	onChoose,
	onProject,
	projectRef,
}: { move: EpicMove } & Choices) {
	const { epic, from, tasks, columns, dependencies } = move;
	const subtasks = tasks.flatMap((task) => task.subtasks);
	const lost = [
		...tasks.flatMap(({ key, title, phase, sprint }) => [
			...(phase ? [[`${key ?? title} phase:`, phase.name]] : []),
			...(sprint ? [[`${key ?? title} sprint:`, sprint.name]] : []),
		]),
		...dependencies.map(({ task, other, direction }) => [
			`${task.key ?? task.title} ${direction === "blocks" ? "blocks" : "blocked by"}:`,
			label(other),
		]),
	];
	return (
		<>
			<p className="mt-3 break-words text-sm">{epic.title}</p>
			<p className="mt-1 break-words text-muted text-sm">
				{`From ${from.name} to ${move.to.name}.`}
			</p>
			<MoveProjectField move={move} onPick={onProject} selectRef={projectRef} />
			{columns ? (
				<>
					<MoveColumnFields
						columns={columns}
						chosen={chosen}
						onChoose={onChoose}
					/>
					<p className="mt-2 text-muted text-sm">Keys stay the same.</p>
				</>
			) : (
				<p className="mt-2 text-muted text-sm">
					Columns, statuses and keys stay the same.
				</p>
			)}
			{tasks.length === 0 ? (
				<p className="mt-2 text-muted text-sm">It has no Tasks.</p>
			) : (
				<Changes>
					<Lines
						title={counted(
							tasks.length,
							"Task moves with it",
							"Tasks move with it",
						)}
						rows={tasks.map(({ key, title, column }) => [
							key ?? "",
							`${title} (${column?.name ?? "no column"})`,
						])}
					/>
					<Lines
						title={counted(
							subtasks.length,
							"Subtask moves with them",
							"Subtasks move with them",
						)}
						rows={subtasks.map(({ key, title }) => [key ?? "", title])}
					/>
					<Lines title={`They lose these links to ${from.name}`} rows={lost} />
				</Changes>
			)}
		</>
	);
}

type Choices = {
	/** The destination chosen for each source column, by its id. */
	chosen: Record<number, number>;
	onChoose: (from: number, to: number) => void;
	onProject: (projectId: number | null) => void;
	projectRef: React.Ref<HTMLSelectElement>;
};

/** What a move takes along and what it removes (#478). */
export function MoveTaskText({
	move,
	...choices
}: { move: ProjectMove | EpicMove } & Choices) {
	return "tasks" in move ? (
		<MoveEpicText move={move} {...choices} />
	) : (
		<TaskText move={move} {...choices} />
	);
}

function TaskText({
	move,
	chosen,
	onChoose,
	onProject,
	projectRef,
}: { move: ProjectMove } & Choices) {
	const { task, from, column, columns, subtasks } = move;
	const lost = lostLinks(move);
	const count = subtasks.length;
	return (
		<>
			<p className="mt-3 break-words text-sm">{task.title}</p>
			<MoveProjectField move={move} onPick={onProject} selectRef={projectRef} />
			{columns ? (
				<MoveColumnFields
					columns={columns}
					chosen={chosen}
					onChoose={onChoose}
				/>
			) : (
				<p className="mt-2 break-words text-muted text-sm">
					{column ? `Column: ${column.name}` : "No column"} (stays the same)
				</p>
			)}
			{count + lost.length === 0 ? (
				<p className="mt-2 text-muted text-sm">Nothing else changes.</p>
			) : (
				<Changes>
					<Lines
						title={
							count === 1
								? "1 Subtask moves with it"
								: `${count} Subtasks move with it`
						}
						rows={subtasks.map(({ key, title }) => [key ?? "", title])}
					/>
					<Lines title={`It loses these links to ${from?.name}`} rows={lost} />
				</Changes>
			)}
		</>
	);
}
