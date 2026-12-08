// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
	avatarTint,
	bumpAvatarRevision,
	initials,
	UserAvatar,
} from "./UserAvatar";

afterEach(cleanup);

describe("initials", () => {
	it.each([
		["Jane Doe", "JD"],
		["cher", "CH"],
		["  Ana  Maria  Lopez ", "AL"],
		["", "?"],
		["   ", "?"],
	])("%j → %s", (name, expected) => {
		expect(initials(name)).toBe(expected);
	});
});

describe("avatarTint", () => {
	it("is stable per user and uses a pastel pair", () => {
		expect(avatarTint(4, "A")).toBe(avatarTint(4, "B"));
		expect(avatarTint(4, "A")).toMatch(/^bg-cat-\w+-200 text-cat-\w+-700$/);
		expect(avatarTint(null, "Sam")).toBe(avatarTint(null, "Sam"));
	});
});

describe("UserAvatar", () => {
	it("shows initials until the image loads, then the image alone", () => {
		const { container, queryByText } = render(
			<UserAvatar userId={7} name="Jane Doe" size={28} />,
		);
		const img = container.querySelector("img");
		expect(img?.getAttribute("src")).toBe("/api/avatars/7");
		expect(img?.className).toContain("invisible");
		expect(queryByText("JD")).not.toBeNull();

		fireEvent.load(img as HTMLImageElement);
		expect(img?.className).not.toContain("invisible");
		expect(queryByText("JD")).toBeNull();
	});

	it("drops the image and keeps the fallback when it fails", () => {
		const { container, getByText } = render(
			<UserAvatar
				userId={7}
				name="Jane Doe"
				size={28}
				fallback={<span>bell</span>}
			/>,
		);
		fireEvent.error(container.querySelector("img") as HTMLImageElement);
		expect(container.querySelector("img")).toBeNull();
		expect(getByText("bell")).not.toBeNull();
	});

	it("asks for no image without a user", () => {
		const { container, getByText } = render(
			<UserAvatar userId={null} name="System" size={28} />,
		);
		expect(container.querySelector("img")).toBeNull();
		expect(getByText("SY")).not.toBeNull();
	});

	it("refetches after the user's avatar changes", () => {
		const { container } = render(
			<UserAvatar userId={9} name="Jane" size={28} />,
		);
		fireEvent.load(container.querySelector("img") as HTMLImageElement);
		act(() => bumpAvatarRevision(9));
		const img = container.querySelector("img");
		expect(img?.getAttribute("src")).toMatch(/^\/api\/avatars\/9\?v=\d+$/);
		expect(img?.className).toContain("invisible");
	});

	it("labels the chip when asked", () => {
		const { getByRole } = render(
			<UserAvatar userId={3} name="Jane" size={24} label="Assigned to Jane" />,
		);
		expect(getByRole("img", { name: "Assigned to Jane" })).not.toBeNull();
	});
});
