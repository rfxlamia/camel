import {
	Activity,
	Bot,
	Briefcase,
	FolderKanban,
	History,
	LayoutDashboard,
	type LucideIcon,
	MessageSquare,
	MessagesSquare,
	Settings,
	SquareKanban,
	Timer,
	Users,
} from "lucide-react";
import type { Mode } from "./shared";

export interface NavItem {
	to: string;
	label: string;
	icon: LucideIcon;
	/** Literal pastel tile classes for the page header (Tailwind needs literals). */
	tint?: string;
	/** Lowercase words that also find the page in search, such as an old name. */
	searchTerms?: string;
}

export const NAV_ITEMS: NavItem[] = [
	{
		to: "/my-work",
		label: "My Work",
		icon: Briefcase,
		tint: "bg-cat-lavender-200 text-cat-lavender-700",
	},
	{ to: "/focus", label: "Focus", icon: Timer },
	{
		to: "/board",
		label: "Tasks",
		searchTerms: "board",
		icon: SquareKanban,
		tint: "bg-cat-peach-200 text-cat-peach-700",
	},
	{
		to: "/projects",
		label: "Projects",
		icon: FolderKanban,
		tint: "bg-cat-rose-200 text-cat-rose-700",
	},
	{
		to: "/messages",
		label: "Messages",
		icon: MessagesSquare,
		tint: "bg-cat-sky-200 text-cat-sky-700",
	},
	{
		to: "/dashboard",
		label: "Dashboard",
		icon: LayoutDashboard,
		tint: "bg-cat-butter-200 text-cat-butter-700",
	},
	{
		to: "/team",
		label: "Team",
		icon: Users,
		tint: "bg-cat-mint-200 text-cat-mint-700",
	},
	{
		to: "/activity",
		label: "Activity",
		icon: Activity,
		tint: "bg-cat-rose-200 text-cat-rose-700",
	},
	{
		to: "/agent",
		label: "Agent",
		icon: Bot,
		tint: "bg-cat-lavender-200 text-cat-lavender-700",
	},
	{
		to: "/chat",
		label: "Chat",
		icon: MessageSquare,
		tint: "bg-cat-sky-200 text-cat-sky-700",
	},
	{
		to: "/history",
		label: "History",
		icon: History,
		tint: "bg-cat-butter-200 text-cat-butter-700",
	},
	{ to: "/settings", label: "Settings", icon: Settings },
];

// Items grouped by mode (Settings lives in footer, kept in NAV_ITEMS for AppLayout pageTitle)
// Activity is intentionally not a top-level nav item — it's a board changelog,
// reachable from the Dashboard "View all" drill-down rather than a primary peer.
export const KANBAN_NAV = NAV_ITEMS.filter((i) =>
	[
		"/my-work",
		"/focus",
		"/board",
		"/projects",
		"/messages",
		"/dashboard",
		"/team",
	].includes(i.to),
);
export const AGENT_NAV = NAV_ITEMS.filter((i) =>
	["/my-work", "/focus", "/agent", "/chat", "/history"].includes(i.to),
);

/**
 * Focus is listed while the workspace has focus mode on (#363), and also while
 * a session is still live, so a timer started before the flag went off can
 * still be found and finished.
 */
export function visibleNav(
	items: NavItem[],
	focusModeEnabled: boolean,
	hasActiveFocusSession = false,
): NavItem[] {
	return focusModeEnabled || hasActiveFocusSession
		? items
		: items.filter((i) => i.to !== "/focus");
}
export const AGENT_PATHS = ["/agent", "/chat", "/history"];
export const SETTINGS_ITEM = NAV_ITEMS.find((i) => i.to === "/settings")!;

export function getModeFromPath(pathname: string): Mode {
	return AGENT_PATHS.some((p) => pathname.startsWith(p)) ? "agent" : "kanban";
}
