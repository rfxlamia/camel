import { afterEach, describe, expect, it, vi } from "vitest";
import {
	BOARD_VIEW_STORAGE_KEY,
	readBoardViewMode,
	writeBoardViewMode,
} from "./boardViewPrefs";

afterEach(() => localStorage.clear());

describe("boardViewPrefs", () => {
	it("returns board when no preference stored", () => {
		expect(readBoardViewMode(7)).toBe("board");
	});

	it("persists and reads per-workspace preference", () => {
		writeBoardViewMode(7, "list");
		writeBoardViewMode(9, "timeline");
		expect(readBoardViewMode(7)).toBe("list");
		expect(readBoardViewMode(9)).toBe("timeline");
	});

	it("opens Timeline for a stored legacy calendar preference", () => {
		localStorage.setItem(
			BOARD_VIEW_STORAGE_KEY,
			JSON.stringify({ "7": "calendar" }),
		);
		expect(readBoardViewMode(7)).toBe("timeline");
	});

	it("opens Board for any other unknown stored value", () => {
		localStorage.setItem(
			BOARD_VIEW_STORAGE_KEY,
			JSON.stringify({ "7": "kanban", "8": 42, "9": null }),
		);
		expect(readBoardViewMode(7)).toBe("board");
		expect(readBoardViewMode(8)).toBe("board");
		expect(readBoardViewMode(9)).toBe("board");
	});

	it("falls back to board when localStorage getItem throws", () => {
		const get = vi
			.spyOn(Storage.prototype, "getItem")
			.mockImplementation(() => {
				throw new Error("blocked");
			});
		expect(readBoardViewMode(1)).toBe("board");
		get.mockRestore();
	});

	it("silently ignores writeBoardViewMode when localStorage setItem throws", () => {
		const set = vi
			.spyOn(Storage.prototype, "setItem")
			.mockImplementation(() => {
				throw new Error("blocked");
			});
		expect(() => writeBoardViewMode(7, "list")).not.toThrow();
		set.mockRestore();
	});
});
