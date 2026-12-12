import { getTrackerPalette } from "../../shared/trackerPalette";
import { UserAvatar } from "../../shared/UserAvatar";
import type { WorkloadMember, WorkloadProjectBucket } from "./workloadTypes";

/**
 * Label for the null-project bucket. Frozen AC1 (#274) names it "Board"; it
 * also holds Tracker items that have no project.
 */
export const NO_PROJECT_LABEL = "Board";

function bucketName(bucket: WorkloadProjectBucket): string {
	return bucket.name ?? NO_PROJECT_LABEL;
}

function bucketKey(bucket: WorkloadProjectBucket): string {
	return bucket.projectId === null ? "none" : String(bucket.projectId);
}

interface Props {
	member: WorkloadMember;
	/** Highest open count in the team; bars are scaled against it. */
	maxOpen: number;
	/** Workspace in-progress limit; undefined while settings load. */
	inProgressLimit?: number;
}

export function WorkloadRow({ member, maxOpen, inProgressLimit }: Props) {
	const overLimit =
		inProgressLimit !== undefined && member.inProgress > inProgressLimit;
	const scale = maxOpen > 0 ? 100 / maxOpen : 0;
	return (
		<li className="grid grid-cols-[minmax(0,12rem)_1fr] items-center gap-x-4 gap-y-1 border-b border-neutral-100 px-4 py-3 last:border-b-0 max-sm:grid-cols-1">
			<div className="flex min-w-0 items-center gap-3">
				<UserAvatar
					userId={member.userId}
					name={member.displayName}
					size={32}
				/>
				<span className="min-w-0 truncate text-sm font-medium text-neutral-900">
					{member.displayName}
				</span>
			</div>
			<div className="min-w-0 space-y-1.5">
				<div className="flex h-3 gap-0.5 overflow-hidden rounded-full border border-neutral-200 bg-white p-px">
					{member.projects.map((bucket) => {
						const label = `${bucketName(bucket)}: ${bucket.open} open, ${bucket.inProgress} in progress`;
						return (
							<span
								key={bucketKey(bucket)}
								role="img"
								aria-label={label}
								title={label}
								className={`h-full min-w-1 rounded-full ${getTrackerPalette(bucket.projectId).dot}`}
								style={{ width: `${bucket.open * scale}%` }}
							/>
						);
					})}
				</div>
				<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-neutral-700">
					<div className="flex min-w-0 flex-wrap gap-x-3 gap-y-0.5">
						{member.projects.map((bucket) => (
							<span
								key={bucketKey(bucket)}
								className="inline-flex items-center gap-1"
							>
								<span
									aria-hidden
									className={`size-2 rounded-full ${getTrackerPalette(bucket.projectId).dot}`}
								/>
								<span>
									{bucketName(bucket)} {bucket.open}
								</span>
							</span>
						))}
					</div>
					<span className="inline-flex shrink-0 items-center gap-2">
						{overLimit && (
							<span className="rounded-full bg-neutral-100 px-2 py-0.5 font-medium text-neutral-600">
								Rebalance?
								<span className="sr-only">
									{" "}
									{member.inProgress} in progress, above the limit of{" "}
									{inProgressLimit}
								</span>
							</span>
						)}
						<span className="tabular-nums">
							{member.open} open · {member.inProgress} in progress
						</span>
					</span>
				</div>
			</div>
		</li>
	);
}
