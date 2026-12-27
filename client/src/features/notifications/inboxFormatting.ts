import { taskPath } from "../../shared/taskLink";
import type { AppNotification, AppNotificationType } from "./notificationTypes";

const absolute = new Intl.DateTimeFormat("id-ID", {
	dateStyle: "medium",
	timeStyle: "short",
});
const relative = new Intl.RelativeTimeFormat("id-ID", { numeric: "auto" });

export function formatInboxTime(iso: string, now = Date.now()) {
	const timestamp = Date.parse(iso);
	if (Number.isNaN(timestamp)) return { absolute: iso, relative: iso };
	const minutes = Math.trunc((timestamp - now) / 60_000);
	const hours = Math.trunc(minutes / 60);
	return {
		absolute: absolute.format(timestamp),
		relative:
			Math.abs(hours) >= 24
				? relative.format(Math.trunc(hours / 24), "day")
				: hours
					? relative.format(hours, "hour")
					: minutes
						? relative.format(minutes, "minute")
						: "Baru saja",
	};
}

const systemTitles: Partial<Record<AppNotificationType, [RegExp, string][]>> = {
	welcome: [
		[
			/^Welcome to (.+)! Start by exploring the board\.$/s,
			"Selamat datang di $1!",
		],
	],
	member_joined: [[/^(.+?) joined (.+)$/s, "$1 bergabung dengan $2"]],
	card_assigned: [
		[/^(.+?) assigned '(.+)' to you$/s, "$1 menugaskan “$2” kepadamu"],
	],
	due_date_reminder: [[/^'(.+)' is due today$/s, "Tenggat “$1” hari ini"]],
	due_date_changed: [
		[/^(.+?) removed due date from '(.+)'$/s, "$1 menghapus tenggat “$2”"],
		[
			/^(.+?) changed due date of '(.+)' from (\S+) to (\S+)$/s,
			"$1 mengubah tenggat “$2” dari $3 ke $4",
		],
		[
			/^(.+?) set due date of '(.+)' to (\S+)$/s,
			"$1 menetapkan tenggat “$2” ke $3",
		],
	],
	commented: [[/^(.+?) commented on '(.+)'$/s, "$1 mengomentari “$2”"]],
	mentioned: [[/^(.+?) mentioned you on '(.+)'$/s, "$1 menyebutmu di “$2”"]],
	sprint_changed: [
		[
			/^(.+?) changed (.+): (\d+) tasks? added, (\d+) removed$/s,
			"$1 mengubah $2: $3 task ditambahkan, $4 dikeluarkan",
		],
		[
			/^(.+?) changed (.+): (\d+) tasks? added$/s,
			"$1 mengubah $2: $3 task ditambahkan",
		],
		[
			/^(.+?) changed (.+): (\d+) tasks? removed$/s,
			"$1 mengubah $2: $3 task dikeluarkan",
		],
	],
	sprint_reminder: [
		[/^(.+) is planned to start today$/s, "$1 dijadwalkan mulai hari ini"],
		[/^(.+) is planned to end today$/s, "$1 dijadwalkan berakhir hari ini"],
	],
	estimate_request: [
		[/^(.+) asked for your estimate$/s, "$1 meminta estimasimu"],
		[
			/^(.+) asked you to estimate (\d+) tasks?$/s,
			"$1 memintamu mengestimasi $2 task",
		],
	],
	estimate_reminder: [
		[/^Your estimate is due today$/, "Estimasimu ditunggu hari ini"],
		[/^(\d+) estimates are due today$/, "$1 estimasimu ditunggu hari ini"],
	],
	replied: [[/^(.+?) replied on '(.+)'$/s, "$1 membalas di “$2”"]],
};

export function inboxTitle({ type, title }: AppNotification): string {
	for (const [pattern, translation] of systemTitles[type] ?? []) {
		if (pattern.test(title)) return title.replace(pattern, translation);
	}
	return title;
}

const day = new Intl.DateTimeFormat("id-ID", {
	dateStyle: "medium",
	timeZone: "UTC",
});

/** The text under the title; the deadline of a request is translated. */
export function inboxBody({ type, body }: AppNotification): string | null {
	if (type !== "estimate_request" || !body) return body;
	return body.replace(/, by (\d{1,2} [A-Z][a-z]+ \d{4})$/, (all, date) => {
		const time = Date.parse(`${date} UTC`);
		return Number.isNaN(time) ? all : `, paling lambat ${day.format(time)}`;
	});
}

/** The page or task that a notification opens; a card without a key has none. */
export function inboxLink({
	type,
	taskKey,
	projectId,
	sourceDeleted,
}: AppNotification): { to: string; label: string } | null {
	if (type === "welcome") return { to: "/board", label: "Buka board" };
	if (taskKey && !sourceDeleted)
		return { to: taskPath(taskKey), label: "Buka task" };
	if (projectId != null)
		return {
			to: `/projects/${projectId}?view=planning`,
			label: "Buka perencanaan",
		};
	return null;
}

export function isSimpleInboxNotice({ type }: AppNotification): boolean {
	return type === "welcome" || type === "member_joined";
}

function startOfDay(date: Date): number {
	date.setHours(0, 0, 0, 0);
	return date.getTime();
}

export function groupInboxByDay(notifications: AppNotification[]) {
	const today = startOfDay(new Date());
	const groups = new Map<string, AppNotification[]>();
	for (const notification of notifications) {
		const days = Math.round(
			(today - startOfDay(new Date(notification.createdAt))) / 86_400_000,
		);
		const key = days <= 0 ? "Hari ini" : days === 1 ? "Kemarin" : "Sebelumnya";
		const group = groups.get(key);
		if (group) group.push(notification);
		else groups.set(key, [notification]);
	}
	return groups;
}
