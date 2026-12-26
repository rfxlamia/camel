// The cards of customized projects, each with its real column (#472). They are
// shown only: nothing is dropped on them or counted.
import type { Card } from "../../types";
import CardView, { type CardSaveHandler } from "./CardView";
import type { Guest } from "./guestCards";

export function GuestCardList({
	guests,
	onOpenCard,
	onSaveCard,
}: {
	guests: readonly Guest[];
	onOpenCard: (card: Card) => void;
	onSaveCard?: CardSaveHandler;
}) {
	if (guests.length === 0) return null;
	return (
		<ul className="mt-2 flex flex-col gap-2">
			{guests.map(({ card, columnTitle }) => (
				<li key={card.id}>
					<p className="mb-1 px-1 text-xs font-semibold break-words text-neutral-700">
						In {columnTitle}
					</p>
					<CardView
						card={card}
						draggable={false}
						onOpen={onOpenCard}
						onSaveCard={onSaveCard}
					/>
				</li>
			))}
		</ul>
	);
}
