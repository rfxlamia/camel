/** Locked feature names (day 1). Same on client features/ and server modules/ when both exist. */
export const FEATURES = [
	"board",
	"tracker",
	"my-work",
	"agent",
	"chat",
	"focus",
	"settings",
	"workspaces",
	"notifications",
	"activity",
	"auth",
];

/** Repository paths scanned by the feature-module guard. */
export const SCAN_ROOTS = ["client/src", "server/src"];

/** Server kernel prefixes (Rule 1 placement + module import walls). */
export const SERVER_KERNEL_PREFIXES = [
	"server/src/core/",
	"server/src/lib/",
	"server/src/db/",
	"server/src/middleware/",
	"server/src/realtime/",
	"server/src/validators/",
	"server/src/config.ts",
	"server/src/auth.ts",
];

/** Client kernel prefixes (Rule 1 placement + module import walls). */
export const CLIENT_KERNEL_PREFIXES = [
	"client/src/shared/",
	"client/src/layout/",
];

/**
 * Kernel files still under type-folders; modules may import until extracted (shrinking allowlist).
 * POSIX paths relative to repo root.
 */
export const KERNEL_IN_WAITING = [];

/**
 * Files exempt from FM-RULE-3's line budget (including 300-on-touch), with the
 * reason each is still oversized. Remove the entry when the file finally fits.
 * POSIX paths relative to repo root.
 */
export const LINE_BUDGET_WAIVERS = new Map([
	// Legacy shared type barrel. The per-module split lives in #232; until it
	// merges, #226's 2-line hasPassword addition would otherwise trip
	// 300-on-touch on a file it only extends by 2 lines.
	["client/src/types.ts", "oversized legacy type barrel — split in #232"],
	// Brand Phase 0 (#234) touched these oversized files with class-string-only
	// edits (token, CTA and atom remaps). Remove each entry when the file is
	// split during its Phase 1 redesign (#235).
	[
		"client/src/features/agent/AgentChatPanel.tsx",
		"class/token-only brand remap + formatter reflow (#234); split in #235",
	],
	[
		"client/src/features/board/BoardCardTaxonomyFields.tsx",
		"class/token-only brand remap + formatter reflow (#234); split in #235",
	],
	[
		"client/src/features/board/CalendarView.tsx",
		"class/token-only brand remap + formatter reflow (#234); split in #235",
	],
	[
		"client/src/features/settings/ManageMembersSection.tsx",
		"class/token-only brand remap + formatter reflow (#234); split in #235",
	],
	[
		"client/src/layout/sidebar/WorkspaceSwitcher.tsx",
		"class/token-only brand remap + formatter reflow (#234); split in #235",
	],
	[
		"client/src/pages/AuthPage.tsx",
		"class/token-only brand remap + formatter reflow (#234); split in #235",
	],
	[
		"client/src/pages/DashboardPage.tsx",
		"class/token-only brand remap + formatter reflow (#234); split in #235",
	],
	[
		"client/src/pages/HistoryPage.tsx",
		"class/token-only brand remap + formatter reflow (#234); split in #235",
	],
	[
		"client/src/pages/InboxPage.tsx",
		"class/token-only brand remap + formatter reflow (#234); split in #235",
	],
	[
		"client/src/pages/LandingPage.tsx",
		"class/token-only brand remap + formatter reflow (#234); split in #235",
	],
	[
		"client/src/pages/TrackerDetailPage.tsx",
		"class/token-only brand remap + formatter reflow (#234); split in #235",
	],
	[
		"client/src/pages/TrackerPage.tsx",
		"class/token-only brand remap + formatter reflow (#234); split in #235",
	],
	[
		"client/src/pages/TrackerProjectPage.tsx",
		"class/token-only brand remap + formatter reflow (#234); split in #235",
	],
	[
		"client/src/shared/TaskTitleEditor.tsx",
		"class/token-only brand remap + formatter reflow (#234); split in #235",
	],
	[
		"client/src/shared/TrackerPropertyPicker.tsx",
		"class/token-only brand remap + formatter reflow (#234); split in #235",
	],
]);
