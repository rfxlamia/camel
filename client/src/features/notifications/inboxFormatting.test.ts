// @vitest-environment node
import { expect, it } from "vitest";
import { inboxBody, inboxLink, inboxTitle } from "./inboxFormatting";
import type { AppNotification } from "./notificationTypes";

it.each([
	["1 task added", "1 task ditambahkan"],
	["1 task removed", "1 task dikeluarkan"],
	["5 tasks added, 1 removed", "5 task ditambahkan, 1 dikeluarkan"],
])("says that a sprint changed: %s (#409)", (changes, text) => {
	const title = `Budi changed Sprint 4: launch: ${changes}`;
	expect(inboxTitle({ type: "sprint_changed", title } as AppNotification)).toBe(
		`Budi mengubah Sprint 4: launch: ${text}`,
	);
});

it.each([
	["start", "mulai"],
	["end", "berakhir"],
])("says that a sprint is planned to %s today (#409)", (what, text) => {
	const title = `Sprint 4 is planned to ${what} today`;
	expect(
		inboxTitle({ type: "sprint_reminder", title } as AppNotification),
	).toBe(`Sprint 4 dijadwalkan ${text} hari ini`);
});

it.each([
	["Maya asked for your estimate", "Maya meminta estimasimu"],
	["Maya asked you to estimate 1 task", "Maya memintamu mengestimasi 1 task"],
	["Maya asked you to estimate 4 tasks", "Maya memintamu mengestimasi 4 task"],
])("says that an estimate is asked for: %s (#410)", (title, text) => {
	expect(
		inboxTitle({ type: "estimate_request", title } as AppNotification),
	).toBe(text);
});

it.each([
	["Copy, by hand, by 28 Dec 2026", "Copy, by hand, paling lambat 28 Des 2026"],
	["Copy, by 3 Sept 2026", "Copy, paling lambat 3 Sep 2026"],
	["Copy, by hand", "Copy, by hand"],
])("translates only the deadline of %s (#410)", (body, text) => {
	const of = (type: string) => inboxBody({ type, body } as AppNotification);
	expect(of("estimate_request")).toBe(text);
	expect(of("commented")).toBe(body);
});

it("opens the Task of a request, or the sprint's project (#410)", () => {
	const to = (n: object) => inboxLink(n as AppNotification)?.to;
	expect(to({ taskKey: "CA-4" })).toBe("/board?task=CA-4");
	expect(to({ taskKey: "CA-4", sourceDeleted: true })).toBeUndefined();
	expect(to({ taskKey: null, projectId: 9 })).toBe("/projects/9?view=planning");
	expect(to({ type: "welcome" })).toBe("/board");
	expect(to({ projectId: null })).toBeUndefined();
});

it.each([
	["Your estimate is due today", "Estimasimu ditunggu hari ini"],
	["3 estimates are due today", "3 estimasimu ditunggu hari ini"],
])("reminds of estimates: %s (#410)", (title, text) => {
	expect(
		inboxTitle({ type: "estimate_reminder", title } as AppNotification),
	).toBe(text);
});
