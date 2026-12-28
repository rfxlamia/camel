import { ChevronDown } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { WorkloadItemRow } from "./WorkloadMemberItems";
import { workloadApi } from "./workloadApi";
import type { WorkAttention, WorkloadItem } from "./workloadTypes";

interface Props {
	/** Mount one instance per workspace (key it), so counts never carry over. */
	workspaceId: number;
	/** Refetches when this changes; the current counts stay up meanwhile. */
	refreshKey: number;
}

/** Dashboard section: counts of stalled and late work that open the items behind them (#405). */
export function AttentionSection({ workspaceId, refreshKey }: Props) {
	const [data, setData] = useState<WorkAttention | null>(null);
	const [failed, setFailed] = useState(false);
	const [loading, setLoading] = useState(true);
	const [retryCount, setRetryCount] = useState(0);
	const sectionRef = useRef<HTMLElement>(null);
	const hadFocus = useRef(false);
	const headingId = useId();

	// biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey and retryCount rerun this request on demand.
	useEffect(() => {
		let ignore = false;
		const settle = (next: WorkAttention | null) => {
			if (ignore) return;
			hadFocus.current =
				sectionRef.current?.contains(document.activeElement) ?? false;
			setData(next);
			setFailed(next === null);
			setLoading(false);
		};
		setLoading(true);
		workloadApi.getAttention(workspaceId).then(settle, () => settle(null));
		return () => {
			ignore = true;
		};
	}, [workspaceId, refreshKey, retryCount]);

	// New results can remove the focused control: keep focus in the section.
	// Before paint, so focus never rests on the page in between.
	useLayoutEffect(() => {
		if (loading || !hadFocus.current) return;
		hadFocus.current = false;
		if (document.activeElement === document.body) sectionRef.current?.focus();
	}, [loading]);

	return (
		<section ref={sectionRef} tabIndex={-1} aria-labelledby={headingId}>
			<h2 id={headingId} className="mb-3 font-semibold text-sm text-strong">
				Needs attention
			</h2>
			{failed && (
				<div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-error-500 bg-error-100 px-4 py-3 text-sm text-error-900">
					<p role="alert">
						Couldn't load aging and overdue work. Check your connection and try
						again.
					</p>
					<button
						type="button"
						className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11 aria-disabled:cursor-wait`}
						aria-disabled={loading}
						onClick={() => {
							if (!loading) setRetryCount((count) => count + 1);
						}}
					>
						{loading ? "Retrying…" : "Retry"}
					</button>
				</div>
			)}
			{!failed && data === null && (
				<p role="status" className="text-sm text-muted">
					Loading aging and overdue work...
				</p>
			)}
			{data && (
				<div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface shadow-md">
					<AttentionRow
						label="Aging"
						hint="Started more than 7 days ago and not finished"
						items={data.aging}
					/>
					<AttentionRow
						label="Overdue"
						hint="Past the due date and not finished"
						items={data.overdue}
					/>
				</div>
			)}
		</section>
	);
}

interface RowProps {
	label: string;
	hint: string;
	items: WorkloadItem[];
}

const rowClass = "flex w-full items-center gap-3 px-5 py-4 text-left";

function AttentionRow(props: RowProps) {
	// Unmounting at 0 also resets the open state.
	if (props.items.length > 0) return <AttentionDisclosure {...props} />;
	return (
		<div className={rowClass}>
			<AttentionCount {...props} />
		</div>
	);
}

function AttentionCount({ label, hint, items }: RowProps) {
	return (
		<>
			<span className="min-w-0 flex-1">
				<span className="block font-medium text-content text-sm">{label}</span>
				<span className="block text-muted text-xs">{hint}</span>
			</span>
			<span className="font-bold text-[1.5625rem] text-content tabular-nums leading-[1.3]">
				{items.length}
			</span>
		</>
	);
}

function AttentionDisclosure(props: RowProps) {
	const [expanded, setExpanded] = useState(false);
	const panelId = useId();
	return (
		<div>
			<button
				type="button"
				aria-expanded={expanded}
				aria-controls={expanded ? panelId : undefined}
				onClick={() => setExpanded((open) => !open)}
				className={`${rowClass} transition-colors hover:bg-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus`}
			>
				<AttentionCount {...props} />
				<ChevronDown
					size={16}
					aria-hidden
					className={`shrink-0 text-muted transition-transform motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`}
				/>
			</button>
			{expanded && (
				<div id={panelId} className="border-line border-t px-5 py-2">
					<ul
						aria-label={`${props.label} items`}
						className="divide-y divide-line"
					>
						{props.items.map((item) => (
							<WorkloadItemRow key={item.id} item={item} />
						))}
					</ul>
				</div>
			)}
		</div>
	);
}
