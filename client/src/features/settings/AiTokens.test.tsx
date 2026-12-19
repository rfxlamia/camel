import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AiTokens } from "./AiTokens";

const created = {
	token: "fake-test-value",
	item: {
		id: 9,
		name: "Laptop",
		expires_at: "2030-01-01",
		scopes: ["tasks:read"],
	},
};
const request = vi.hoisted(() => vi.fn());
vi.mock("../../shared/apiRequest", () => ({
	createApiRequest: () => request,
}));

beforeEach(() => {
	request.mockReset();
	request.mockImplementation(async (_path: string, init?: RequestInit) =>
		init?.method === "POST" ? created : [],
	);
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});
test("only read enabled by default", async () => {
	render(<AiTokens workspaceId={1} />);
	expect(screen.getByText(/does not revoke these tokens/)).toBeTruthy();
	expect(
		((await screen.findByLabelText("Read board")) as HTMLInputElement).checked,
	).toBe(true);
	expect(
		(screen.getByLabelText("Delete tasks") as HTMLInputElement).checked,
	).toBe(false);
});

test.each([
	true,
	false,
])("copy token with clipboard allowed=%s", async (allowed) => {
	const writeText = vi.fn(async () => {
		if (!allowed) throw new Error("denied");
	});
	const previous = Object.getOwnPropertyDescriptor(navigator, "clipboard");
	Object.defineProperty(navigator, "clipboard", {
		configurable: true,
		value: { writeText },
	});
	try {
		render(<AiTokens workspaceId={1} />);
		const days = screen.getByRole("combobox", {
			name: "Expires in",
		}) as HTMLSelectElement;
		expect(days.value).toBe("30");
		fireEvent.change(days, { target: { value: "90" } });
		const input = screen.getByLabelText("Token name");
		fireEvent.change(input, { target: { value: "Laptop" } });
		const generate = screen.getByRole("button", { name: "Generate token" });
		await waitFor(() =>
			expect((generate as HTMLButtonElement).disabled).toBe(false),
		);
		fireEvent.click(generate);
		const post = request.mock.calls.find(([, init]) => init?.method === "POST");
		expect(JSON.parse(post?.[1].body)).toMatchObject({ days: 90 });
		const secret = (await screen.findByLabelText(
			"New token",
		)) as HTMLInputElement;
		expect(writeText).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Copy token" }));
		await screen.findByText(
			allowed ? "Copied" : "Copy the selected token manually.",
		);
		expect(writeText).toHaveBeenCalledWith("fake-test-value");
		if (!allowed) expect(secret.selectionEnd).toBe(secret.value.length);
		fireEvent.click(screen.getByText("I saved it"));
		expect(screen.queryByLabelText("New token")).toBeNull();
	} finally {
		if (previous) Object.defineProperty(navigator, "clipboard", previous);
		else Reflect.deleteProperty(navigator, "clipboard");
	}
});

test("keeps the list warning when a later reload fails", async () => {
	request.mockImplementation(async (_path: string, init?: RequestInit) => {
		if (init?.method === "POST") return created;
		throw new Error("offline");
	});
	render(<AiTokens workspaceId={1} />);
	expect((await screen.findByRole("alert")).textContent).toContain(
		"Could not load tokens",
	);
	fireEvent.change(screen.getByLabelText("Token name"), {
		target: { value: "Laptop" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Generate token" }));
	expect(
		((await screen.findByLabelText("New token")) as HTMLInputElement).value,
	).toBe("fake-test-value");
	expect(screen.getByRole("alert").textContent).toContain(
		"Could not load tokens",
	);
	expect(screen.queryByText("No active tokens in this workspace.")).toBeNull();
});

test("clears the list warning after the reload succeeds", async () => {
	let loads = 0;
	request.mockImplementation(async (_path: string, init?: RequestInit) => {
		if (init?.method === "POST") return created;
		loads += 1;
		if (loads === 1) throw new Error("offline");
		return [
			created.item,
			{
				id: 2,
				name: "Desk",
				expires_at: "2030-01-01",
				scopes: ["tasks:read"],
			},
		];
	});
	render(<AiTokens workspaceId={1} />);
	await screen.findByRole("alert");
	fireEvent.change(screen.getByLabelText("Token name"), {
		target: { value: "Laptop" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Generate token" }));
	expect(await screen.findByText("Desk")).toBeTruthy();
	expect(
		screen.queryByText("Could not load tokens. Reopen settings to retry."),
	).toBeNull();
});

test("revoking another token keeps the new secret", async () => {
	let items = [
		{
			id: 2,
			name: "Desk",
			expires_at: "2030-01-01",
			scopes: ["tasks:read"],
		},
	];
	request.mockImplementation(async (path: string, init?: RequestInit) => {
		if (init?.method === "POST") return created;
		if (init?.method === "DELETE") {
			items = items.filter((item) => !path.endsWith("/" + item.id));
			return undefined;
		}
		return items;
	});
	vi.stubGlobal("confirm", () => true);
	render(<AiTokens workspaceId={1} />);
	await screen.findByText("Desk");
	fireEvent.change(screen.getByLabelText("Token name"), {
		target: { value: "Laptop" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Generate token" }));
	expect(
		((await screen.findByLabelText("New token")) as HTMLInputElement).value,
	).toBe("fake-test-value");
	await waitFor(() =>
		expect(screen.getAllByRole("button", { name: "Revoke" })).toHaveLength(1),
	);
	fireEvent.click(screen.getByRole("button", { name: "Revoke" }));
	await waitFor(() => expect(screen.queryByText("Desk")).toBeNull());
	expect((screen.getByLabelText("New token") as HTMLInputElement).value).toBe(
		"fake-test-value",
	);
});

test("revoking the new token clears its secret", async () => {
	request.mockImplementation(async (_path: string, init?: RequestInit) => {
		if (init?.method === "POST") return created;
		return [created.item];
	});
	vi.stubGlobal("confirm", () => true);
	render(<AiTokens workspaceId={1} />);
	await screen.findByText("Laptop");
	fireEvent.change(screen.getByLabelText("Token name"), {
		target: { value: "Laptop" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Generate token" }));
	await screen.findByLabelText("New token");
	fireEvent.click(screen.getByRole("button", { name: "Revoke" }));
	await waitFor(() => expect(screen.queryByLabelText("New token")).toBeNull());
});
