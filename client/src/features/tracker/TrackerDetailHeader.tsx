import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

interface TrackerDetailHeaderProps {
	itemKey: string;
	onBack: () => void;
	/** Trailing slot, e.g. the focus entry button. */
	actions?: ReactNode;
}

/**
 * Breadcrumb only — the item's identity lives in the title below, the way an
 * issue reads as a document rather than a form.
 */
export default function TrackerDetailHeader({
	itemKey,
	onBack,
	actions,
}: TrackerDetailHeaderProps) {
	return (
		<div className="sticky top-0 z-20 flex h-11 items-center gap-1.5 border-neutral-200 border-b bg-white px-4 md:px-6">
			<button
				type="button"
				onClick={onBack}
				className="-ml-1.5 rounded-md p-1.5 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
				aria-label="Back to tracker"
			>
				<ArrowLeft size={15} aria-hidden />
			</button>
			<button
				type="button"
				onClick={onBack}
				className="rounded-full px-1.5 py-1 text-neutral-600 text-sm transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
			>
				Tracker
			</button>
			<span className="text-neutral-300" aria-hidden>
				/
			</span>
			<span className="px-1.5 font-mono text-neutral-900 text-sm tabular-nums">
				{itemKey}
			</span>
			<div className="ml-auto">{actions}</div>
		</div>
	);
}
