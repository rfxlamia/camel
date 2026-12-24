// @vitest-environment node
import { expect, it } from "vitest";
import { inboxTitle } from "./inboxFormatting";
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
