import { ChevronRight } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { Link } from "react-router";

export interface PageCrumb {
	label: string;
	to: string;
}

interface Props {
	workspaceName?: string;
	/** Links between the workspace and the current page. */
	crumbs?: PageCrumb[];
	title: string;
	/** Replaces the visible title (e.g. an inline rename form). */
	editor?: ReactNode;
	/** Inline pills beside the title. */
	meta?: ReactNode;
	/** Small controls beside the title. */
	actions?: ReactNode;
}

const crumbLinkClass =
	"truncate rounded-sm hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600";

/**
 * Breadcrumb over a large title — the identity column of the shared app
 * header (camel-2.0 reference). Used for the route default and for pages that
 * take over the header with their own crumbs and title.
 */
export default function PageIdentity({
	workspaceName,
	crumbs = [],
	title,
	editor,
	meta,
	actions,
}: Props) {
	const showCrumbs = Boolean(workspaceName) || crumbs.length > 0;
	return (
		<div className="min-w-0">
			{showCrumbs && (
				<nav
					aria-label="Breadcrumb"
					className="flex min-w-0 items-center gap-1 text-sm text-neutral-600"
				>
					{workspaceName && (
						<>
							<span className="truncate">{workspaceName}</span>
							<ChevronRight size={12} className="shrink-0" aria-hidden />
						</>
					)}
					{crumbs.map((crumb) => (
						<Fragment key={crumb.to}>
							<Link to={crumb.to} className={crumbLinkClass}>
								{crumb.label}
							</Link>
							<ChevronRight size={12} className="shrink-0" aria-hidden />
						</Fragment>
					))}
					<span className="sr-only" aria-current="page">
						{title}
					</span>
				</nav>
			)}
			{editor ? (
				<>
					<h1 className="sr-only">{title}</h1>
					{editor}
				</>
			) : (
				<div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
					<h1 className="min-w-0 truncate text-xl font-bold text-ink md:text-2xl">
						{title}
					</h1>
					{meta && <div className="flex items-center gap-2">{meta}</div>}
					{actions && (
						<div className="flex shrink-0 items-center gap-1">{actions}</div>
					)}
				</div>
			)}
		</div>
	);
}
