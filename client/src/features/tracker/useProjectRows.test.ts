import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { makeProject } from "../../shared/trackerFixtures.test-support";
import { useProjectRows } from "./useProjectRows";

type Row = { id: number; projectId: number; version: number };
const row = (id: number, version = 1): Row => ({ id, projectId: 1, version });
const project = makeProject({ id: 1 });

/** A promise that the test settles. */
function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (reason: Error) => void;
	const promise = new Promise<T>((yes, no) => {
		resolve = yes;
		reject = no;
	});
	return { promise, resolve, reject };
}

/** A fetcher whose answers arrive when the test says so. */
function manualFetch() {
	const answers: Array<ReturnType<typeof deferred<Row[]>>> = [];
	const fetchRows = vi.fn(() => {
		const answer = deferred<Row[]>();
		answers.push(answer);
		return answer.promise;
	});
	return { answers, fetchRows };
}

function setup() {
	const { answers, fetchRows } = manualFetch();
	const hook = renderHook(
		(props: { scope: string; project: typeof project }) =>
			useProjectRows<Row>(7, props.project, fetchRows, props.scope),
		{ initialProps: { scope: "all", project } },
	);
	const answer = (index: number, rows: Row[]) =>
		act(async () => answers[index]?.resolve(rows));
	return { ...hook, answers, answer, fetchRows };
}

afterEach(cleanup);

it("never lets an older answer replace a newer one", async () => {
	const { result, rerender, answer } = setup();
	rerender({ scope: "all", project: { ...project } });
	await answer(1, [row(2)]);
	await answer(0, [row(1)]);
	expect(result.current.rows).toEqual([row(2)]);
});

it("shows no rows of another scope, also when the next load fails", async () => {
	const { result, rerender, answer, answers } = setup();
	await answer(0, [row(1)]);
	rerender({ scope: "ended", project });
	expect(result.current).toMatchObject({ rows: [], loaded: false });
	await act(async () => answers[1]?.reject(new Error("offline")));
	expect(result.current).toMatchObject({
		rows: [],
		loaded: false,
		failed: true,
	});
	rerender({ scope: "ended", project: { ...project } });
	await answer(2, [row(2)]);
	expect(result.current).toMatchObject({ rows: [row(2)], failed: false });
});

it("loads the scope that is shown when a change ends after it changed", async () => {
	const { result, rerender, answer, fetchRows } = setup();
	await answer(0, [row(1)]);
	const saving = deferred<Row>();
	let change: Promise<Row>;
	act(() => {
		change = result.current.change(() => saving.promise);
	});
	rerender({ scope: "ended", project });
	await answer(1, [row(9)]);
	await act(async () => {
		saving.resolve(row(9, 2));
		await change;
	});
	expect(fetchRows).toHaveBeenCalledTimes(3);
	await answer(2, [row(9, 2)]);
	expect(result.current.rows).toEqual([row(9, 2)]);
});

it("keeps a deleted row out when the next load fails", async () => {
	const { result, answer, answers } = setup();
	await answer(0, [row(1), row(2)]);
	await act(() => result.current.remove(1, async () => {}));
	await act(async () => answers[1]?.reject(new Error("offline")));
	await waitFor(() => expect(result.current.failed).toBe(true));
	expect(result.current.rows).toEqual([row(2)]);
});
