import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { taskPath, useTaskLink } from "../../shared/taskLink";
import { UserAvatar } from "../../shared/UserAvatar";
import { useAnchoredPopover } from "../../shared/useAnchoredPopover";
import { workloadApi } from "../workload";

type Member = { id: number; name: string; open: number; inProgress: number };
type Props = { workspaceId: number; projectId: number; members: Member[] };
type Tasks = Awaited<ReturnType<typeof workloadApi.listMemberItems>>["items"];

function MemberTasks({
	workspaceId,
	projectId,
	member,
	anchor,
	close,
}: Omit<Props, "members"> & {
	member: Member;
	anchor: HTMLButtonElement;
	close: () => void;
}) {
	const anchorRef = useRef(anchor);
	const popoverRef = useRef<HTMLDivElement>(null);
	const style = useAnchoredPopover({
		open: true,
		anchorRef,
		popoverRef,
		onClose: (reason) => {
			close();
			if (reason === "escape") anchor.focus();
		},
		fallbackWidth: 480,
		fallbackHeight: 320,
	});
	useEffect(() => {
		popoverRef.current?.focus({ preventScroll: true });
	}, []);

	const [tasks, setTasks] = useState<Tasks | "error" | null>(null);
	const [attempt, retry] = useState(0);
	const link = useTaskLink();
	// biome-ignore lint/correctness/useExhaustiveDependencies: retry repeats the request for the same member.
	useEffect(() => {
		let ignore = false;
		workloadApi.listMemberItems(workspaceId, member.id).then(
			({ items }) => {
				if (!ignore)
					setTasks(items.filter((task) => task.projectId === projectId));
			},
			() => {
				if (!ignore) setTasks("error");
			},
		);
		return () => {
			ignore = true;
		};
	}, [workspaceId, projectId, member, attempt]);
	return createPortal(
		<div
			role="dialog"
			aria-label={member.name + " open tasks"}
			tabIndex={-1}
			ref={popoverRef}
			style={style}
			className="w-[30rem] max-w-[95vw] rounded-lg bg-surface p-4 text-sm shadow-lg outline-none"
		>
			<p className="font-semibold wrap-anywhere">{member.name}</p>
			{tasks === null ? (
				<p role="status">Loading tasks…</p>
			) : tasks === "error" ? (
				<p role="alert">
					Couldn't load tasks.{" "}
					<button
						type="button"
						className="cursor-pointer text-primary-700"
						onClick={() => {
							setTasks(null);
							retry((n) => n + 1);
						}}
					>
						Try again
					</button>
				</p>
			) : tasks.length === 0 ? (
				<p>No open tasks.</p>
			) : (
				<ul className="mt-2 max-h-[min(20rem,55vh)] overflow-y-auto overscroll-contain">
					{tasks.map((task) => (
						<li key={task.id}>
							<Link
								{...link(taskPath(task.key))}
								onClick={close}
								className="flex flex-wrap items-baseline gap-x-2 rounded-sm py-2 hover:bg-neutral-100 focus-visible:outline-focus"
							>
								<span className="text-neutral-700">{task.key}</span>
								<span className="min-w-0 flex-[1_1_9rem] wrap-anywhere">
									{task.title}
								</span>
								<span className="text-neutral-700 wrap-anywhere">
									{task.status.name}
								</span>
							</Link>
						</li>
					))}
				</ul>
			)}
		</div>,
		document.body,
	);
}

export function TeamWorkload({ workspaceId, projectId, members }: Props) {
	const [selected, setSelected] = useState<{
		id: number;
		anchor: HTMLButtonElement;
	} | null>(null);
	const maxOpen = Math.max(1, ...members.map((m) => m.open));
	return (
		<section className="min-w-0">
			{members.length === 0 ? (
				<p className="text-muted">No assigned open items.</p>
			) : (
				<>
					<div className="mb-2 flex flex-wrap gap-x-4 text-sm text-neutral-700">
						<span className="flex items-center gap-2">
							<i className="size-2 rounded-full bg-[var(--chart-wip)]" />
							In progress
						</span>
						<span className="flex items-center gap-2">
							<i className="size-2 rounded-full bg-neutral-300" />
							Not started
						</span>
					</div>
					<ul>
						{members.map((m) => {
							const open = selected?.id === m.id;
							const counts = `${m.open} open, ${m.inProgress} in progress`;
							return (
								<li key={m.id}>
									<button
										type="button"
										aria-expanded={open}
										aria-label={`${m.name}, ${counts}`}
										aria-haspopup="dialog"
										onClick={(e) =>
											setSelected(
												open ? null : { id: m.id, anchor: e.currentTarget },
											)
										}
										className="group @container/member flex w-full cursor-pointer items-center gap-3 rounded-sm py-2 pr-1 text-left hover:bg-neutral-100 focus-visible:outline-focus"
									>
										<span className="relative shrink-0">
											<UserAvatar userId={m.id} name={m.name} size={32} />
											<span className="pointer-events-none absolute bottom-full left-0 z-10 hidden w-max max-w-48 rounded-sm bg-neutral-900 px-2 py-1 text-sm text-white wrap-anywhere group-hover:block group-focus-visible:block">
												{m.name}
											</span>
										</span>
										<span className="grid min-w-0 flex-1 items-center gap-x-3 gap-y-1.5 @min-[24rem]/member:grid-cols-[1fr_10rem]">
											<span className="min-w-0">
												<span
													className="block h-3 overflow-hidden rounded-full bg-neutral-300"
													style={{ width: `${(100 * m.open) / maxOpen}%` }}
												>
													<span
														className="block h-full bg-[var(--chart-wip)]"
														style={{
															width: `${(100 * m.inProgress) / m.open}%`,
														}}
													/>
												</span>
											</span>
											<span className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm tabular-nums">
												<strong className="font-semibold">{m.open} open</strong>
												<span className="text-label">
													{m.inProgress} in progress
												</span>
											</span>
										</span>
									</button>
									{open && (
										<MemberTasks
											anchor={selected.anchor}
											close={() => setSelected(null)}
											workspaceId={workspaceId}
											projectId={projectId}
											member={m}
										/>
									)}
								</li>
							);
						})}
					</ul>
				</>
			)}
		</section>
	);
}
