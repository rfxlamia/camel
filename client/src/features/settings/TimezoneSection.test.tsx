import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TimezoneSection } from "./TimezoneSection";

const api = vi.hoisted(() => ({ getTimezone: vi.fn(), setTimezone: vi.fn() }));
vi.mock("../../api", () => ({ api }));
afterEach(cleanup);
it("saves a selected zone", async () => {
	api.getTimezone.mockResolvedValueOnce({ timezone: "UTC" });
	api.setTimezone.mockResolvedValueOnce({ timezone: "Asia/Jakarta" });
	render(<TimezoneSection workspaceId={7} canEdit />);
	const select = await screen.findByRole("combobox", {
		name: "Workspace timezone",
	});
	fireEvent.change(select, { target: { value: "Asia/Jakarta" } });
	fireEvent.click(screen.getByText("Save timezone"));
	await screen.findByText("Timezone saved.");
	expect(
		screen.getByRole("heading", { level: 4, name: "Workspace timezone" }),
	).toBeTruthy();
	expect(api.setTimezone).toHaveBeenCalledWith(7, "Asia/Jakarta");
});
it("shows the stored zone read-only and separates errors from UTC", async () => {
	api.getTimezone
		.mockResolvedValueOnce({ timezone: "Etc/GMT+2" })
		.mockRejectedValueOnce(new Error());
	const view = render(<TimezoneSection workspaceId={1} canEdit={false} />);
	await screen.findByText("Etc/GMT+2");
	expect(screen.queryByText("Save timezone")).toBeNull();
	view.rerender(<TimezoneSection key={2} workspaceId={2} canEdit={false} />);
	await screen.findByRole("alert");
	expect(screen.queryByText("UTC")).toBeNull();
});
