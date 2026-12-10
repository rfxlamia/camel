import { useMemo, useSyncExternalStore } from "react";
import type { MyWorkItem } from "../../shared/myWorkTypes";
import {
	getMyWorkMutationRevision,
	subscribeToMyWorkMutations,
} from "../../shared/workItemMutations";
import statInProgress from "./assets/stat-in-progress.webp";
import statNotStarted from "./assets/stat-not-started.webp";
import { HeroCard, StatCard } from "./MyWorkSummaryCards";
import { projectMyWorkListItems } from "./myWorkMutationReconciliation";
import { statCopy } from "./myWorkSummaryCopy";
import { summarizeMyWork } from "./myWorkSummaryCounts";

/** Active-scope overview: one hero card plus two quiet stat cards. */
export default function MyWorkSummary({ items }: { items: MyWorkItem[] }) {
	const revision = useSyncExternalStore(
		subscribeToMyWorkMutations,
		getMyWorkMutationRevision,
		() => 0,
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: revision invalidates the mutation projection.
	const counts = useMemo(
		() => summarizeMyWork(projectMyWorkListItems(items, "active")),
		[items, revision],
	);
	return (
		<section
			aria-label="Summary"
			className="grid grid-cols-1 gap-3 md:grid-cols-[1.35fr_1fr_1fr]"
		>
			<HeroCard counts={counts} />
			<StatCard
				label="In progress"
				value={counts.inProgress}
				testId="my-work-summary-in-progress"
				group="started"
				illustration={statInProgress}
				copy={statCopy("inProgress", counts.inProgress)}
			/>
			<StatCard
				label="Not started"
				value={counts.notStarted}
				testId="my-work-summary-not-started"
				group="backlog"
				illustration={statNotStarted}
				copy={statCopy("notStarted", counts.notStarted)}
			/>
		</section>
	);
}
