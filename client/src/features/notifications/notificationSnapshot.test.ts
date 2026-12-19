// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readNotification } from "./notificationSnapshot";
import type {
	AppNotification,
	NotificationsResponse,
} from "./notificationTypes";

function row(
	id: number,
	sourceDeleted: boolean,
	readAt: string | null = null,
): AppNotification {
	return {
		id,
		type: "mentioned",
		title: "t",
		body: null,
		cardId: null,
		actorId: null,
		readAt,
		sourceDeleted,
		createdAt: "2026-12-19T00:00:00.000Z",
	};
}

function snapshot(
	notifications: AppNotification[],
	unreadCount: number,
): NotificationsResponse {
	return { notifications, unreadCount, nextCursor: null };
}

describe("readNotification (#379)", () => {
	it("stamps a deleted-source row without subtracting an active unread", () => {
		const before = snapshot([row(1, true), row(2, false)], 1);
		const after = readNotification(1)(before);
		expect(after.notifications[0]?.readAt).toEqual(expect.any(String));
		expect(after.notifications[1]?.readAt).toBeNull();
		expect(after.unreadCount).toBe(1);
	});

	it("decrements when the unread row is still active", () => {
		const before = snapshot([row(1, true), row(2, false)], 1);
		const after = readNotification(2)(before);
		expect(after.notifications[1]?.readAt).toEqual(expect.any(String));
		expect(after.notifications[0]?.readAt).toBeNull();
		expect(after.unreadCount).toBe(0);
	});

	it("returns the same snapshot when the id is missing", () => {
		const before = snapshot([row(1, true), row(2, false)], 1);
		expect(readNotification(9)(before)).toBe(before);
	});

	it("returns the same snapshot when the row is already read", () => {
		const before = snapshot(
			[row(1, true, "2026-12-18T00:00:00.000Z"), row(2, false)],
			1,
		);
		expect(readNotification(1)(before)).toBe(before);
	});
});
