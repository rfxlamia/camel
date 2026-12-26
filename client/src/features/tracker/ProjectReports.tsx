import { Link } from "react-router";
import { linkClass } from "../../shared/atomClasses";
import { workItemSourcePath } from "../../shared/workItemPath";
import type { WorkItem } from "./trackerTypes";

export function ProjectReports({ items }: { items: WorkItem[] }) {
	return (
		<section
			aria-label="Project reports"
			className="col-span-full flex min-w-0 flex-col gap-6 px-4 pb-8 text-content text-sm md:px-6"
		>
			<section>
				<h2 className="mb-3 font-semibold text-strong">Project items</h2>
				{items.length === 0 ? (
					<p className="text-muted">No items in this project yet.</p>
				) : (
					<ul className="divide-y divide-line">
						{items.map((item) => (
							<li
								key={item.id}
								className="flex flex-wrap justify-between gap-2 py-2"
							>
								<Link
									className={`${linkClass} wrap-anywhere`}
									to={workItemSourcePath(item)}
								>
									{item.key} {item.title}
								</Link>
								<span className="text-muted">{item.status.name}</span>
							</li>
						))}
					</ul>
				)}
			</section>
		</section>
	);
}
