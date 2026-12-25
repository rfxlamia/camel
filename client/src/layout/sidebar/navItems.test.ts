// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
	AGENT_NAV,
	AGENT_PATHS,
	getModeFromPath,
	KANBAN_NAV,
	NAV_ITEMS,
	visibleNav,
} from "./navItems";

describe("getModeFromPath", () => {
	it("returns 'agent' for /agent", () => {
		expect(getModeFromPath("/agent")).toBe("agent");
	});

	it("returns 'agent' for /history", () => {
		expect(getModeFromPath("/history")).toBe("agent");
	});

	it("returns 'agent' for a nested /agent/abc (startsWith match)", () => {
		expect(getModeFromPath("/agent/abc")).toBe("agent");
	});

	it("returns 'kanban' for /board", () => {
		expect(getModeFromPath("/board")).toBe("kanban");
	});

	it("returns 'kanban' for /settings (default branch, not special-cased here)", () => {
		expect(getModeFromPath("/settings")).toBe("kanban");
	});

	it("returns 'kanban' for /dashboard", () => {
		expect(getModeFromPath("/dashboard")).toBe("kanban");
	});

	it("returns 'kanban' for /team", () => {
		expect(getModeFromPath("/team")).toBe("kanban");
	});
});

describe("mode nav order", () => {
	it("puts My Work first in KANBAN_NAV", () => {
		expect(KANBAN_NAV.map((i) => i.to)).toEqual([
			"/my-work",
			"/focus",
			"/board",
			"/projects",
			"/messages",
			"/dashboard",
			"/team",
		]);
	});

	it("puts My Work first in AGENT_NAV", () => {
		expect(AGENT_NAV.map((i) => i.to)).toEqual([
			"/my-work",
			"/focus",
			"/agent",
			"/chat",
			"/history",
		]);
	});
});

describe("workspace Tasks entry (#479)", () => {
	it("names /board Tasks and leaves no entry called Board", () => {
		expect(NAV_ITEMS.find((i) => i.to === "/board")?.label).toBe("Tasks");
		expect(NAV_ITEMS.map((i) => i.label)).not.toContain("Board");
	});
});

describe("chat nav", () => {
	it("AGENT_NAV includes /chat", () => {
		expect(AGENT_NAV.map((i) => i.to)).toContain("/chat");
	});
	it("AGENT_PATHS includes /chat", () => {
		expect(AGENT_PATHS).toContain("/chat");
	});
	it("getModeFromPath returns agent for /chat and /chat/:threadId", () => {
		expect(getModeFromPath("/chat")).toBe("agent");
		expect(getModeFromPath("/chat/42")).toBe("agent");
	});
});

describe("visibleNav (#363)", () => {
	it("keeps Focus when focus mode is on", () => {
		expect(visibleNav(KANBAN_NAV, true)).toEqual(KANBAN_NAV);
	});

	it("removes only Focus when focus mode is off", () => {
		expect(visibleNav(AGENT_NAV, false).map((i) => i.to)).toEqual([
			"/my-work",
			"/agent",
			"/chat",
			"/history",
		]);
	});

	it("keeps Focus when focus mode is off but a session is still live", () => {
		expect(visibleNav(AGENT_NAV, false, true)).toEqual(AGENT_NAV);
	});
});
