import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AiTokens } from "./AiTokens";

const request = vi.hoisted(() => vi.fn());
vi.mock("../../shared/apiRequest", () => ({ createApiRequest: () => request }));
const path = "/workspaces/42/ai-tokens";
const item = {
	id: 5,
	name: "Laptop",
	scopes: ["tasks:read"],
	expires_at: "2030-01-01",
};
const setup = {
	id: 12,
	code: "setup_" + "1".repeat(64),
	expires_at: new Date(Date.now() + 300000).toISOString(),
};
let state: string;
const writeText = vi.fn();
beforeEach(() => {
	state = "waiting";
	writeText.mockReset();
	vi.stubGlobal("navigator", {
		userAgent: "Macintosh",
		clipboard: { writeText },
	});
	request.mockReset().mockImplementation(async (url, init) => {
		if (url === path) return state === "redeemed" ? [item] : [];
		if (url === path + "/setup") return setup;
		if (init?.method === "POST") {
			if (JSON.parse(init.body).match !== "012345") throw Error("wrong");
			state = "approved";
		}
		return { state };
	});
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});
async function generate() {
	render(<AiTokens workspaceId={42} />);
	expect(screen.queryByText("Copy setup instructions")).toBeNull();
	fireEvent.change(screen.getByLabelText("Token name"), {
		target: { value: "Laptop" },
	});
	const button = screen.getByText("Generate token") as HTMLButtonElement;
	await waitFor(() => expect(button.disabled).toBe(false));
	fireEvent.click(button);
	await waitFor(() =>
		expect(request.mock.calls.some(([url]) => url === path + "/setup")).toBe(
			true,
		),
	);
	expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({
		name: "Laptop",
		days: 30,
		scopes: ["tasks:read"],
	});
}
test.each([
	"Windows",
	"macOS",
	"Linux",
])("copy only setup information for %s", async (os) => {
	await generate();
	const select = (await screen.findByLabelText(
		"Operating system",
	)) as HTMLSelectElement;
	expect(select.value).toBe("macOS");
	expect(
		screen.getByRole("heading", { level: 4, name: "Connect Codex CLI" }),
	).toBeTruthy();
	fireEvent.change(select, { target: { value: os } });
	fireEvent.click(screen.getByText("Copy setup instructions"));
	await screen.findByText("Instructions copied.");
	const prompt = writeText.mock.calls[0][0];
	for (const text of [
		os,
		setup.code,
		location.origin + "/downloads/camel-mcp.mjs",
		"--setup " + location.origin + " 42",
		"stdin",
	])
		expect(prompt).toContain(text);
	expect(prompt).not.toContain("camel_");
});
test("manual copy and cancel", async () => {
	writeText.mockRejectedValue(Error());
	await generate();
	fireEvent.click(await screen.findByText("Copy setup instructions"));
	expect(
		(
			(await screen.findByLabelText(
				"Setup instructions",
			)) as HTMLTextAreaElement
		).value,
	).toContain(setup.code);
	fireEvent.click(screen.getByText("Cancel setup"));
	await screen.findByText("Generate token");
	expect(
		request.mock.calls.some(
			([url, init]) => url === path + "/setup/12" && init?.method === "DELETE",
		),
	).toBe(true);
});
test("match with leading zero, retry, refresh and revoke", async () => {
	state = "claimed";
	await generate();
	const input = await screen.findByLabelText("Device code");
	expect(screen.queryByText("Copy setup instructions")).toBeNull();
	for (const value of ["111111", "012345"]) {
		fireEvent.change(input, { target: { value } });
		fireEvent.click(screen.getByText("Approve device"));
		if (value === "111111") await screen.findByText(/Check the device code/);
	}
	await screen.findByText(/Waiting for the installer/);
	state = "redeemed";
	await screen.findByText(/Token issued/, {}, { timeout: 4500 });
	vi.stubGlobal("confirm", () => true);
	fireEvent.click(await screen.findByText("Revoke"));
	await waitFor(() =>
		expect(
			request.mock.calls.some(
				([url, init]) => url === path + "/5" && init?.method === "DELETE",
			),
		).toBe(true),
	);
});
test("a fast local clock cannot expire a pending setup", async () => {
	request
		.mockResolvedValueOnce([])
		.mockResolvedValueOnce({ ...setup, expires_at: "2020-01-01" });
	await generate();
	await waitFor(() =>
		expect(request.mock.calls.some(([url]) => url === path + "/setup/12")).toBe(
			true,
		),
	);
	expect(screen.getByText("Copy setup instructions")).toBeTruthy();
});
test("server expiry stops offering copy", async () => {
	request
		.mockResolvedValueOnce([])
		.mockResolvedValueOnce(setup)
		.mockRejectedValueOnce({ status: 404 });
	await generate();
	await screen.findByText(/Setup expired/);
	expect(screen.queryByText("Copy setup instructions")).toBeNull();
});
test("shows a list error", async () => {
	request.mockRejectedValueOnce(Error());
	render(<AiTokens workspaceId={42} />);
	expect((await screen.findByRole("alert")).textContent).toContain(
		"Could not load tokens",
	);
});

test("a missing status after approval does not imply failure", async () => {
	request
		.mockResolvedValueOnce([])
		.mockResolvedValueOnce(setup)
		.mockResolvedValueOnce({ state: "approved" })
		.mockRejectedValueOnce({ status: 404 });
	await generate();
	await screen.findByText(/Could not confirm whether a token was issued/);
	expect(screen.queryByText(/Setup expired/)).toBeNull();
});
