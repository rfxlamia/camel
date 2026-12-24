// The question a move out of a project answers with, and its yes (#478).
import type { Response } from "supertest";
import { expect } from "vitest";

/** Sends the change, checks that it asks first, and confirms that preview. */
export async function confirmMove(
	send: (body: object) => Promise<Response> | PromiseLike<Response>,
	body: object,
): Promise<Response> {
	const asked = await send(body);
	expect(asked.body).toMatchObject({ code: "project_move" });
	expect(asked.status).toBe(409);
	return send({ ...body, confirmMove: asked.body.move.token });
}
