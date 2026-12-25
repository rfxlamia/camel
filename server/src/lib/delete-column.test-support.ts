import type { Express } from "express";
import request from "supertest";

/**
 * Deletes a column as a member does who checks no card (#472): every card of it
 * is deleted. Answers like the DELETE, or like the preview when that refuses.
 */
export async function deleteColumnAndCards(app: Express, columnUrl: string) {
	const preview = await request(app).get(`${columnUrl}/deletion`);
	if (preview.status !== 200) return preview;
	return request(app)
		.delete(columnUrl)
		.send({ token: preview.body.token, moveCardIds: [] });
}
