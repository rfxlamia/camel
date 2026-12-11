import { ArrowLeft } from "lucide-react";

const ACTION_CLASS =
	"mt-4 inline-flex items-center gap-1.5 text-primary-600 text-sm hover:text-primary-700";

interface TrackerProjectNoticeProps {
	kind: "not-found" | "load-error";
	onAction: () => void;
}

/** Full-page message for a missing project or a failed load. */
export default function TrackerProjectNotice({
	kind,
	onAction,
}: TrackerProjectNoticeProps) {
	return (
		<div className="min-h-full bg-white px-4 py-16 text-center md:px-6">
			{kind === "not-found" ? (
				<>
					<p className="text-neutral-600 text-sm">Project not found.</p>
					<button type="button" onClick={onAction} className={ACTION_CLASS}>
						<ArrowLeft size={14} aria-hidden />
						Back to Projects
					</button>
				</>
			) : (
				<>
					<p className="text-neutral-600 text-sm">
						Couldn&apos;t load the tracker. Check your connection and try again.
					</p>
					<button type="button" onClick={onAction} className={ACTION_CLASS}>
						Retry
					</button>
				</>
			)}
		</div>
	);
}
