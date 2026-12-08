/** A card comment as the server returns it (GET/POST /cards/:cardId/comments). */
export interface CardComment {
	id: number;
	cardId: number;
	body: string;
	author: { id: number; username: string | null; displayName: string } | null;
	attachments: never[];
	createdAt: string;
}
