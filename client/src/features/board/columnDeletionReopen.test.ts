// @vitest-environment node
// #472 (R0): a deletion that reopens completed work asks once, then sends the
// confirmation again with the listed ancestors.
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	configureRequestBoundaryForTests,
	createApiRequest,
	resetRequestBoundaryForTests,
} from "../../shared/apiRequest";
import {
	hostWorkItemPrompts,
	pendingWorkItemPrompts,
} from "../../shared/workItemPrompts";
import { createBoardApi } from "./boardApi";

const ancestors = [
	{ id: 4, key: "VAN-4", title: "Launch", type: "epic", version: 2 },
	{ id: 5, key: "VAN-5", title: "Ship", type: "task", version: 3 },
];
const confirmation = { token: "t", moveCardIds: [9], toColumnId: 13 };

const fetchImpl = vi.fn<typeof fetch>();
let unhost = () => {};

afterEach(() => {
	unhost();
	resetRequestBoundaryForTests();
	fetchImpl.mockReset();
});

async function deleteAsking(yes: boolean) {
	configureRequestBoundaryForTests({ fetchImpl });
	unhost = hostWorkItemPrompts(vi.fn());
	fetchImpl
		.mockResolvedValueOnce(
			Response.json(
				{ error: "Confirm", code: "completed_ancestors", ancestors },
				{ status: 409 },
			),
		)
		.mockResolvedValue(new Response(null, { status: 204 }));
	const done = createBoardApi(createApiRequest()).deleteColumn(
		7,
		12,
		confirmation,
	);
	await vi.waitFor(() => expect(pendingWorkItemPrompts()).toHaveLength(1));
	const [asked] = pendingWorkItemPrompts();
	expect(asked.prompt).toMatchObject({ kind: "reopen", ancestors });
	asked.answer(yes);
	return done;
}

const sent = () =>
	fetchImpl.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));

describe("deleting a column that reopens completed work", () => {
	it("sends the confirmation again with the listed ancestors", async () => {
		await deleteAsking(true);

		expect(sent()).toEqual([
			confirmation,
			{
				...confirmation,
				reopenAncestors: [
					{ id: 4, version: 2 },
					{ id: 5, version: 3 },
				],
			},
		]);
	});

	it("sends nothing more when the member declines", async () => {
		await expect(deleteAsking(false)).rejects.toMatchObject({
			code: "change_declined",
		});

		expect(sent()).toEqual([confirmation]);
	});
});
