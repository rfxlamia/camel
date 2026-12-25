import { describe, expect, it } from "vitest";
import { type FlowRow, toFlowRecords } from "./flow-records.js";

const at = (day: number) => new Date(Date.UTC(2026, 0, day));

function row(values: Partial<FlowRow> = {}): FlowRow {
	return {
		card_id: 1,
		period: false,
		created_at: at(1),
		started_at: at(2),
		done_at: at(5),
		left_at: null,
		returned_at: null,
		reopened: false,
		...values,
	};
}
const period = (values: Partial<FlowRow>) =>
	row({ period: true, left_at: at(10), ...values });
const one = (...rows: FlowRow[]) => {
	const records = toFlowRecords(rows);
	expect(records).toHaveLength(1);
	return records[0];
};

describe("toFlowRecords", () => {
	it("makes one record of a row and its periods", () => {
		const record = one(row(), period({ returned_at: at(12) }));
		expect(record.doneAt).toEqual(at(5));
		expect(record.absences).toHaveLength(1);
		expect(record.live).toEqual({ startedAt: at(2), doneAt: at(5) });
	});

	it("opens a period for a deleted row that has no open one", () => {
		const record = one(row({ left_at: at(10) }));
		expect(record.absences).toEqual([
			{ from: at(10), to: null, state: { startedAt: at(2), doneAt: at(5) } },
		]);
		expect(record.live).toBeNull();
		expect(record.doneAt).toEqual(at(5));
	});

	it("does not repeat the open period of a deleted row", () => {
		const record = one(row({ left_at: at(10) }), period({}));
		expect(record.absences).toHaveLength(1);
	});

	it("takes all timestamps from the recorded completion", () => {
		const record = one(
			row({ done_at: null, created_at: at(3), started_at: null }),
			period({ returned_at: at(12) }),
		);
		expect(record).toMatchObject({
			createdAt: at(1),
			startedAt: at(2),
			doneAt: at(5),
			live: { startedAt: null, doneAt: null },
		});
	});

	it("drops a completion that was reopened", () => {
		const record = one(
			row({ done_at: null }),
			period({ returned_at: at(12), reopened: true }),
		);
		expect(record.doneAt).toBeNull();
	});

	it("passes over a completion made while the card did not count", () => {
		const record = one(
			row({ done_at: at(11) }),
			period({ returned_at: at(12) }),
			period({ done_at: at(11), left_at: at(14), returned_at: at(15) }),
		);
		expect(record.doneAt).toEqual(at(5));
	});

	it("keeps a card that only has periods", () => {
		const record = one(period({}));
		expect(record.doneAt).toEqual(at(5));
		expect(record.live).toBeNull();
	});
});
