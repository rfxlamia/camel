import { ArrowUpRight, ChevronRight } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { Link } from "react-router";
import type { RollupResult } from "../../shared/trackerRollup";
export function SummaryRow({
	icon,
	name,
	status,
	meta,
	progress,
	planning = "?view=planning",
	children,
}: {
	icon: ReactNode;
	name: string;
	status: string;
	meta?: ReactNode;
	progress?: RollupResult;
	planning?: string;
	children: ReactNode;
}) {
	const [open, setOpen] = useState(false);
	const id = useId();
	return (
		<li>
			<div className="relative space-y-1.5 rounded-sm py-3 pl-[46px] pr-9 text-sm text-neutral-700 hover:bg-neutral-100">
				<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
					<button
						type="button"
						aria-expanded={open}
						aria-describedby={`${id} ${meta ? id + "-meta" : ""} ${progress ? id + "-count" : ""}`.trim()}
						onClick={() => setOpen(!open)}
						className="-ml-[46px] flex min-w-0 cursor-pointer items-center text-left text-base font-medium text-content after:absolute after:inset-0 focus-visible:outline-focus"
					>
						<span className="mr-2 flex shrink-0 items-center gap-2">
							<ChevronRight
								size={14}
								aria-hidden
								className={`text-neutral-700 ${open ? "rotate-90" : ""}`}
							/>
							{icon}
						</span>
						<span className="wrap-anywhere">{name}</span>
					</button>
					<span
						id={id}
						className={
							status === "Active" || status === "Done"
								? "flex items-center gap-1.5 text-success-900"
								: "flex items-center gap-1.5"
						}
					>
						<i
							className={`size-2 rounded-full ${status === "Active" || status === "Done" ? "bg-success-500" : status === "In progress" ? "bg-primary-500" : "bg-neutral-300"}`}
						/>
						{status}
					</span>
				</div>
				{meta && <div id={id + "-meta"}>{meta}</div>}
				{progress &&
					(progress.kind === "percent" ? (
						<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
							<div
								role="progressbar"
								aria-label="Progress"
								aria-valuenow={Math.round(progress.ratio * 100)}
								className="h-1.5 max-w-sm flex-[1_1_6rem] overflow-hidden rounded-full bg-neutral-200"
							>
								<div
									className="h-full bg-success-500"
									style={{ width: `${progress.ratio * 100}%` }}
								/>
							</div>
							<span id={id + "-count"} className="tabular-nums">
								{progress.completed} of {progress.total}{" "}
								{progress.total === 1 ? "task" : "tasks"} done
							</span>
						</div>
					) : (
						<span id={id + "-count"}>
							{progress.kind === "no-tasks" ? "No tasks" : "No active work"}
						</span>
					))}
				{open && (
					<Link
						to={planning}
						aria-label="Open in Planning"
						title="Open in Planning"
						className="absolute right-0 top-2 z-10 grid size-8 place-items-center rounded-sm text-neutral-700 hover:bg-neutral-200 hover:text-primary-700 focus-visible:outline-focus"
					>
						<ArrowUpRight size={17} aria-hidden />
					</Link>
				)}
			</div>
			{open && <div className="ml-[46px] pb-3">{children}</div>}
		</li>
	);
}
