import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getAvatar = vi.fn();
const saveAvatar = vi.fn();
const removeAvatar = vi.fn();
const showToast = vi.fn();
const bumpAvatarRevision = vi.fn();

vi.mock("../../api", () => ({
	api: {
		getAvatar: () => getAvatar(),
		saveAvatar: (...a: unknown[]) => saveAvatar(...a),
		removeAvatar: () => removeAvatar(),
	},
	ApiError: class ApiError extends Error {},
}));
vi.mock("../../shared/ToastContext", () => ({
	useShowToast: () => showToast,
}));
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ user: { id: 5, displayName: "Vee" } }),
}));
vi.mock("../../shared/UserAvatar", () => ({
	bumpAvatarRevision: (id: number) => bumpAvatarRevision(id),
}));

import { AvatarSection } from "./AvatarSection";

const parts = {
	face: 8,
	hair: 33,
	eyes: 6,
	mouth: 10,
	outfit: 25,
	accessory: 11,
	facialHair: 9,
	bg: 7,
};
const saved = {
	v: 1,
	face: 2,
	hair: 3,
	eyes: 1,
	mouth: 4,
	outfit: 5,
	accessory: 1,
	facialHair: 1,
	bg: 2,
};

beforeEach(() => {
	getAvatar.mockResolvedValue({ config: null, parts });
	saveAvatar.mockImplementation(async (config) => ({ config }));
	removeAvatar.mockResolvedValue(undefined);
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	vi.useRealTimers();
});

describe("AvatarSection", () => {
	it("starts from the starter look and saves it", async () => {
		render(<AvatarSection />);
		expect(screen.getByRole("status").textContent).toBe(
			"Loading avatar options…",
		);
		await screen.findByText(/No avatar yet/);
		expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: "Next hair" }));
		expect(screen.getByText("2 / 33")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Save avatar" }));

		await waitFor(() =>
			expect(saveAvatar).toHaveBeenCalledWith(
				expect.objectContaining({ v: 1, hair: 2, bg: 1 }),
			),
		);
		await waitFor(() =>
			expect(showToast).toHaveBeenCalledWith("Avatar saved", "success"),
		);
		expect(bumpAvatarRevision).toHaveBeenCalledWith(5);
		expect(screen.getByRole("button", { name: "Remove" })).toBeTruthy();
	});

	it("shows a saved avatar, keeps Save off until something changes, and removes it", async () => {
		getAvatar.mockResolvedValue({ config: saved, parts });
		render(<AvatarSection />);
		const save = await screen.findByRole("button", { name: "Save avatar" });
		expect((save as HTMLButtonElement).disabled).toBe(true);

		fireEvent.click(screen.getByRole("button", { name: "Mint" }));
		expect((save as HTMLButtonElement).disabled).toBe(false);

		fireEvent.click(screen.getByRole("button", { name: "Remove" }));
		await waitFor(() =>
			expect(showToast).toHaveBeenCalledWith("Avatar removed", "success"),
		);
		expect(removeAvatar).toHaveBeenCalled();
	});

	it("updates the preview after a short pause", async () => {
		getAvatar.mockResolvedValue({ config: saved, parts });
		render(<AvatarSection />);
		await screen.findByRole("button", { name: "Save avatar" });
		vi.useFakeTimers();
		fireEvent.click(screen.getByRole("button", { name: "Next face" }));
		const img = screen.getByAltText("Avatar preview");
		act(() => vi.advanceTimersByTime(200));
		expect(img.getAttribute("src")).toContain("face=3");
	});

	it("says so plainly when the avatar can't load", async () => {
		getAvatar.mockRejectedValue(new Error("down"));
		render(<AvatarSection />);
		await screen.findByText("Couldn't load your avatar.");
		getAvatar.mockResolvedValue({ config: null, parts });
		fireEvent.click(screen.getByRole("button", { name: "Try again" }));
		await screen.findByText(/No avatar yet/);
	});

	it("shows None for an empty optional part", async () => {
		render(<AvatarSection />);
		await screen.findByText(/No avatar yet/);
		expect(screen.getAllByText("None")).toHaveLength(3);
	});
});
