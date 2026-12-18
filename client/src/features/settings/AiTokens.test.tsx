import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { AiTokens } from "./AiTokens";

afterEach(cleanup);
vi.mock("../../shared/apiRequest", () => ({
	createApiRequest: () => async (_path: string, init?: RequestInit) =>
		init?.method === "POST"
			? {
					token: "fake-test-value",
					item: {
						id: 9,
						name: "Laptop",
						expires_at: "2030-01-01",
						scopes: ["tasks:read"],
					},
				}
			: [],
}));
test("only read enabled by default", async () => {
	render(<AiTokens workspaceId={1} />);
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
		const input = screen.getByLabelText("Token name");
		fireEvent.change(input, { target: { value: "Laptop" } });
		const generate = screen.getByRole("button", { name: "Generate token" });
		await waitFor(() =>
			expect((generate as HTMLButtonElement).disabled).toBe(false),
		);
		fireEvent.click(generate);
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
