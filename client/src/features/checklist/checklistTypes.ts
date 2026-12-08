/** A card checklist item as the server returns it (#237). */
export interface ChecklistItem {
	id: number;
	cardId: number;
	title: string;
	done: boolean;
	position: number;
	createdAt: string;
}
