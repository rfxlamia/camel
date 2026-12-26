import { CardBody } from "./CardBody";

export { CardBody };

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { memo } from "react";
import type { Card } from "../../types";
import type { BoardContextValue } from "./boardContextDefinition";
import { CardDetailsReveal, useCardDetailsHover } from "./CardDetailsReveal";

export type CardSaveHandler = BoardContextValue["saveCard"];

interface Props {
	card: Card;
	onOpen: (card: Card) => void;
	/** Enables in-place property editing; omit for a read-only card. */
	onSaveCard?: CardSaveHandler;
	/** False for a card that only shows where it is (#472). */
	draggable?: boolean;
}

export default memo(CardView);

function CardView({ card, onOpen, onSaveCard, draggable = true }: Props) {
	const {
		attributes,
		listeners,
		setNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({
		id: `card-${card.id}`,
		data: { type: "card", card },
		disabled: !draggable,
	});
	const details = useCardDetailsHover();

	return (
		<div
			ref={setNodeRef}
			style={{
				transform: CSS.Transform.toString(transform),
				transition,
			}}
			{...(draggable && attributes)}
			{...(draggable && listeners)}
			onPointerDownCapture={details.collapseOnAction}
			onKeyDownCapture={details.collapseOnAction}
			onClick={details.revealOnClick}
			onPointerEnter={details.onPointerEnter}
			onPointerLeave={details.onPointerLeave}
			onPointerMove={details.onPointerMove}
			className={`group relative ${
				draggable ? "cursor-grab touch-none active:cursor-grabbing" : ""
			} rounded-lg border border-neutral-200 bg-white py-2.5 pr-3 pl-3.5 shadow-md transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-px hover:border-neutral-300 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 ${
				isDragging ? "opacity-40" : ""
			}`}
		>
			<CardBody
				card={card}
				onDueDateChange={
					onSaveCard
						? (dueDate) =>
								onSaveCard(card.id, { dueDate, version: card.version })
						: undefined
				}
				onAssigneesChange={
					onSaveCard
						? (assigneeIds) =>
								onSaveCard(card.id, { assigneeIds, version: card.version })
						: undefined
				}
				onPriorityChange={
					onSaveCard
						? (priorityId) =>
								onSaveCard(card.id, { priorityId, version: card.version })
						: undefined
				}
				onLabelsChange={
					onSaveCard
						? (labelIds) =>
								onSaveCard(card.id, { labelIds, version: card.version })
						: undefined
				}
				onProjectChange={
					onSaveCard
						? (projectId) =>
								onSaveCard(card.id, {
									projectId,
									phaseId: null,
									version: card.version,
								})
						: undefined
				}
				onPhaseChange={
					onSaveCard
						? (phaseId) =>
								onSaveCard(card.id, { phaseId, version: card.version })
						: undefined
				}
				checklistEditable={Boolean(onSaveCard)}
				commentsInteractive={Boolean(onSaveCard)}
			/>
			<CardDetailsReveal
				title={card.title}
				revealed={details.revealed}
				instant={details.instant}
				onOpen={() => onOpen(card)}
			/>
		</div>
	);
}
