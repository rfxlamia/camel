import { CalendarDays } from "lucide-react";
import { tagClass } from "../../shared/atomClasses";
import type { MyWorkItem } from "../../shared/myWorkTypes";
import { RowAvatars } from "./MyWorkRowTags";
import type { MyWorkDueTone } from "./myWorkDueDate";

// Full literals so Tailwind can see every class. Today and Overdue are tinted
// pills (brief: `-100` bg + `-900` text); a later date is quiet plain text.
const TONE_CLASS: Record<MyWorkDueTone, string> = {
	overdue: `${tagClass} bg-error-100 text-error-900`,
	today: `${tagClass} bg-warning-100 text-warning-900`,
	neutral: "inline-flex items-center font-medium text-neutral-600",
};

function dueCopy(tone: MyWorkDueTone, date: string) {
	if (tone === "overdue")
		return { text: "Overdue", label: `Overdue, due ${date}` };
	if (tone === "today") return { text: "Today", label: "Due today" };
	return { text: date, label: `Due ${date}` };
}

/** Due date and assignees on one line at the row's trailing edge. */
export function RowDueMeta({
	formatted,
	tone,
	assignees = [],
}: {
	formatted: string | null;
	tone: MyWorkDueTone | null;
	assignees?: MyWorkItem["assignees"];
}) {
	const copy = formatted && tone ? dueCopy(tone, formatted) : null;
	if (!copy && assignees.length === 0) return null;
	return (
		<span
			data-testid="my-work-end"
			className="flex shrink-0 items-center gap-3 whitespace-nowrap text-xs tabular-nums"
		>
			{copy && tone ? (
				<span className={`gap-1 ${TONE_CLASS[tone]}`} aria-label={copy.label}>
					<CalendarDays size={12} aria-hidden />
					{copy.text}
				</span>
			) : null}
			<RowAvatars assignees={assignees} />
		</span>
	);
}
