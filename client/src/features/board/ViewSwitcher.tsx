import { ChartGantt, Columns3, List } from "lucide-react";
import type { BoardViewMode } from "./boardViewPrefs";

const VIEWS: { mode: BoardViewMode; label: string; icon: typeof Columns3 }[] = [
	{ mode: "board", label: "Board", icon: Columns3 },
	{ mode: "list", label: "List", icon: List },
	{ mode: "timeline", label: "Timeline", icon: ChartGantt },
];

export default function ViewSwitcher({
	value,
	onChange,
}: {
	value: BoardViewMode;
	onChange: (mode: BoardViewMode) => void;
}) {
	return (
		<div
			className="inline-flex items-center gap-1"
			role="tablist"
			aria-label="Board view"
		>
			{VIEWS.map(({ mode, label, icon: Icon }) => {
				const active = value === mode;
				return (
					<button
						key={mode}
						type="button"
						role="tab"
						aria-selected={active}
						onClick={() => onChange(mode)}
						className={`inline-flex min-h-9 items-center gap-1.5 rounded-t-sm border-b-[3px] px-2.5 pt-0.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-primary-600 ${
							active
								? "border-ink text-ink"
								: "border-transparent text-neutral-600 hover:text-ink"
						}`}
					>
						<Icon size={14} aria-hidden />
						{label}
					</button>
				);
			})}
		</div>
	);
}
