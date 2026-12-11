import type { LucideIcon } from "lucide-react";
import { tagClass } from "../../shared/atomClasses";

const emptyClass =
	"inline-flex items-center gap-1 rounded-full border border-dashed border-neutral-400 px-1.5 py-0.5 text-sm font-medium text-neutral-600";

/**
 * Closed face of a card's project or phase chip: the name in a neutral pill,
 * or a dashed "No …" chip when unset.
 */
export function CardPlacementFace({
	icon: Icon,
	label,
	name,
	emptyText,
}: {
	icon: LucideIcon;
	label: string;
	name: string | null;
	emptyText: string;
}) {
	if (!name) {
		return (
			<span className={emptyClass}>
				<Icon size={11} aria-hidden />
				{emptyText}
			</span>
		);
	}
	return (
		<span
			className={`${tagClass} max-w-full min-w-0 gap-1.5 bg-neutral-100 text-neutral-700`}
			title={`${label}: ${name}`}
		>
			<Icon size={12} className="shrink-0" aria-hidden />
			<span className="sr-only">{label}: </span>
			<span className="truncate">{name}</span>
		</span>
	);
}
