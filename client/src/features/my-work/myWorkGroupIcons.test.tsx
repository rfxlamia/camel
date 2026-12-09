// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { InProgressIcon, NotStartedIcon } from "./myWorkGroupIcons";
import { MY_WORK_GROUP_STYLE } from "./myWorkGroupStyle";

afterEach(() => cleanup());

describe("My Work group icons", () => {
	it("gives Not started a ring with a centre dot, unlike the Mark done circle", () => {
		const { container } = render(
			<NotStartedIcon
				size={16}
				className="text-cat-lavender-700"
				aria-hidden
			/>,
		);
		const svg = container.querySelector("svg");
		expect(svg?.getAttribute("width")).toBe("16");
		expect(svg?.getAttribute("viewBox")).toBe("0 0 20 20");
		expect(svg?.getAttribute("class")).toBe("text-cat-lavender-700");
		expect(svg?.getAttribute("aria-hidden")).toBe("true");
		const circles = container.querySelectorAll("circle");
		expect(circles).toHaveLength(2);
		expect(circles[1].getAttribute("r")).toBe("2.2");
		expect(circles[1].getAttribute("fill")).toBe("currentColor");
	});

	it("gives In progress an open arc with a play mark", () => {
		const { container } = render(<InProgressIcon size={20} />);
		const paths = container.querySelectorAll("path");
		expect(paths).toHaveLength(2);
		expect(paths[0].getAttribute("d")).toBe("M10 2.5a7.5 7.5 0 1 1-5.3 2.2");
		expect(paths[1].getAttribute("fill")).toBe("currentColor");
	});

	it("is what the group style uses", () => {
		expect(MY_WORK_GROUP_STYLE.backlog.icon).toBe(NotStartedIcon);
		expect(MY_WORK_GROUP_STYLE.started.icon).toBe(InProgressIcon);
	});
});
