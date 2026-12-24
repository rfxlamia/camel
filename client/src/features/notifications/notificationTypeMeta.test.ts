// @vitest-environment node
import { describe, expect, it } from "vitest";
import { notificationTypeMeta } from "./InboxNotificationItem";
import type { AppNotificationType } from "./notificationTypes";

describe("notificationTypeMeta (#237)", () => {
	it("gives the comment types their own icon and label", () => {
		const unknown = notificationTypeMeta("nope" as AppNotificationType);
		const types: AppNotificationType[] = ["commented", "mentioned", "replied"];
		const metas = types.map(notificationTypeMeta);
		for (const meta of metas) expect(meta.icon).not.toBe(unknown.icon);
		expect(new Set(metas.map((m) => m.icon)).size).toBe(3);
		expect(metas.map((m) => m.label)).toEqual([
			"Komentar",
			"Sebutan",
			"Balasan",
		]);
	});

	it("tells the planning notifications apart (#409, #410)", () => {
		const metas = (
			[
				"sprint_changed",
				"sprint_reminder",
				"estimate_request",
				"estimate_reminder",
			] as const
		).map(notificationTypeMeta);
		expect(metas.map((m) => m.label)).toEqual([
			"Perubahan sprint",
			"Pengingat sprint",
			"Permintaan estimasi",
			"Pengingat estimasi",
		]);
		expect(new Set(metas.map((m) => m.icon)).size).toBe(4);
	});
});
