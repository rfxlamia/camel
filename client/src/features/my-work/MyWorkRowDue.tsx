import { ArrowUpRight, CalendarDays } from "lucide-react";
import { tagClass } from "../../shared/atomClasses";
import type { MyWorkItem } from "../../shared/myWorkTypes";
import { RowAvatars } from "./MyWorkRowTags";
import type { MyWorkDueTone } from "./myWorkDueDate";

// Full literals so Tailwind can see every class (brief: `-100` bg + `-900` text).
const TONE_CLASS: Record<MyWorkDueTone, string> = {
	overdue: "bg-error-100 text-error-900",
	today: "bg-warning-100 text-warning-900",
	neutral: "bg-neutral-100 text-neutral-700",
};

function dueCopy(tone: MyWorkDueTone, date: string) {
	if (tone === "overdue")
		return { text: "Overdue", label: `Overdue, due ${date}` };
	if (tone === "today") return { text: "Today", label: "Due today" };
	return { text: date, label: `Due ${date}` };
}

/** Assignees, due chip and the hover "Open" hint on the row's trailing edge. */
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
	return (
		<span className="flex w-[5.75rem] shrink-0 flex-col items-end gap-1 text-right text-xs tabular-nums sm:w-28">
			<RowAvatars assignees={assignees} />
			{copy && tone ? (
				<span
					className={`${tagClass} gap-1 ${TONE_CLASS[tone]}`}
					aria-label={copy.label}
				>
					<CalendarDays size={12} aria-hidden />
					{copy.text}
				</span>
			) : null}
			<span className="inline-flex items-center gap-1 text-primary-700 opacity-0 transition-opacity motion-reduce:transition-none group-hover/row:opacity-100 group-focus-visible/row:opacity-100">
				Open
				<ArrowUpRight size={13} aria-hidden />
			</span>
		</span>
	);
}
