// A status that no workspace column has, with the guest cards of it (#472). It
// is registered as a droppable only so that a drop on it goes nowhere.
import { useDroppable } from "@dnd-kit/core";
import type { Card } from "../../types";
import { STATUS_GROUP_PREFIX } from "./boardPageUtils";
import type { CardSaveHandler } from "./CardView";
import { GuestCardList } from "./GuestCardList";
import type { Guest } from "./guestCards";

export function GuestStatusGroup({
	status,
	guests,
	onOpenCard,
	onSaveCard,
}: {
	status: string;
	guests: readonly Guest[];
	onOpenCard: (card: Card) => void;
	onSaveCard: CardSaveHandler;
}) {
	const { setNodeRef } = useDroppable({
		id: `${STATUS_GROUP_PREFIX}${status}`,
	});
	return (
		<section
			ref={setNodeRef}
			aria-label={status}
			className="max-h-full w-72 shrink-0 overflow-y-auto rounded-lg border border-neutral-200 bg-neutral-100 p-2.5 scrollbar-none"
		>
			<h2 className="px-1 text-[15px] font-bold text-ink">{status}</h2>
			<GuestCardList
				guests={guests}
				onOpenCard={onOpenCard}
				onSaveCard={onSaveCard}
			/>
		</section>
	);
}
