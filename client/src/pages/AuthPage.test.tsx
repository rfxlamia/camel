import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mockStartOAuth = vi.fn();
const mockLogin = vi.fn();
vi.mock("../api", () => ({
	api: {
		login: (...a: unknown[]) => mockLogin(...a),
		register: vi.fn(),
		startOAuth: (...a: unknown[]) => mockStartOAuth(...a),
	},
	ApiError: class ApiError extends Error {
		status: number;
		constructor(status: number) {
			super("api error");
			this.status = status;
		}
	},
}));

import AuthPage from "./AuthPage";

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("AuthPage — OAuth buttons", () => {
	it("links each auth mode to its own URL", () => {
		const onAuth = vi.fn();
		const { rerender } = render(<AuthPage onAuth={onAuth} />);
		expect(
			screen.getAllByRole("link", {
				name: /create account|create an account/i,
			}),
		).toHaveLength(2);
		for (const link of screen.getAllByRole("link", {
			name: /create account|create an account/i,
		})) {
			expect(link.getAttribute("href")).toBe("/signup");
		}
		rerender(<AuthPage onAuth={onAuth} initialMode="register" />);
		expect(
			screen
				.getAllByRole("link", { name: "Sign in" })
				.map((link) => link.getAttribute("href")),
		).toEqual(["/login", "/login"]);
	});

	it("renders 'Sign in with Google' and 'Sign in with GitHub' buttons", () => {
		render(<AuthPage onAuth={vi.fn()} />);
		expect(
			screen.getByRole("button", { name: /sign in with google/i }),
		).toBeTruthy();
		expect(
			screen.getByRole("button", { name: /sign in with github/i }),
		).toBeTruthy();
	});

	it("calls api.startOAuth('google') when Sign in with Google is clicked", () => {
		render(<AuthPage onAuth={vi.fn()} />);
		fireEvent.click(
			screen.getByRole("button", { name: /sign in with google/i }),
		);
		expect(mockStartOAuth).toHaveBeenCalledWith("google");
	});

	it("calls api.startOAuth('github') when Sign in with GitHub is clicked", () => {
		render(<AuthPage onAuth={vi.fn()} />);
		fireEvent.click(
			screen.getByRole("button", { name: /sign in with github/i }),
		);
		expect(mockStartOAuth).toHaveBeenCalledWith("github");
	});

	it("shows 'Login cancelled' message when oauthError prop is 'cancelled'", () => {
		render(<AuthPage onAuth={vi.fn()} oauthError="cancelled" />);
		expect(screen.getByText(/login cancelled/i)).toBeTruthy();
	});
});

describe("AuthPage — shared fields (#362 wave 5b)", () => {
	const field = (el: Element) => el.className.split(/\s+/);
	const SHARED = [
		"rounded-field",
		"border-field",
		"h-10",
		"text-sm",
		"any-pointer-coarse:text-base",
		"pl-9",
	];

	it("renders username, display name and password as default shared fields", () => {
		render(<AuthPage onAuth={vi.fn()} initialMode="register" />);
		for (const el of [
			screen.getByPlaceholderText("Username"),
			screen.getByLabelText("Display name", { exact: false }),
			screen.getByLabelText("Password", { exact: true }),
		])
			expect(field(el)).toEqual(expect.arrayContaining(SHARED));
	});

	it("keeps the show password button inside the field and toggling", () => {
		render(<AuthPage onAuth={vi.fn()} />);
		const password = screen.getByLabelText("Password", { exact: true });
		const toggle = screen.getByRole("button", { name: "Show password" });
		expect(password.parentElement?.contains(toggle)).toBe(true);
		expect(field(password)).toContain("pr-11");
		expect(password.getAttribute("type")).toBe("password");
		fireEvent.click(toggle);
		expect(password.getAttribute("type")).toBe("text");
		expect(screen.getByRole("button", { name: "Hide password" })).toBeTruthy();
	});

	it("marks username and password invalid when the server rejects them", async () => {
		const { ApiError } = await import("../api");
		mockLogin.mockRejectedValue(
			new (ApiError as never as new (s: number) => Error)(401),
		);
		render(<AuthPage onAuth={vi.fn()} />);
		const username = screen.getByPlaceholderText("Username");
		const password = screen.getByLabelText("Password", { exact: true });
		expect(username.getAttribute("aria-invalid")).toBeNull();
		fireEvent.change(username, { target: { value: "ana" } });
		fireEvent.change(password, { target: { value: "wrongpass" } });
		fireEvent.click(screen.getByRole("button", { name: /^Sign in$/ }));
		const alert = await screen.findByRole("alert");
		await waitFor(() =>
			expect(username.getAttribute("aria-invalid")).toBe("true"),
		);
		expect(password.getAttribute("aria-invalid")).toBe("true");
		expect(username.getAttribute("aria-describedby")).toBe(alert.id);
	});

	it("does not mark the fields invalid when the server can't be reached", async () => {
		mockLogin.mockRejectedValue(new TypeError("fetch failed"));
		render(<AuthPage onAuth={vi.fn()} />);
		fireEvent.change(screen.getByPlaceholderText("Username"), {
			target: { value: "ana" },
		});
		fireEvent.change(screen.getByLabelText("Password", { exact: true }), {
			target: { value: "whatever1" },
		});
		fireEvent.click(screen.getByRole("button", { name: /^Sign in$/ }));
		await screen.findByRole("alert");
		expect(
			screen.getByPlaceholderText("Username").getAttribute("aria-invalid"),
		).toBeNull();
	});

	it("no longer uses the old input atoms", () => {
		const code = readFileSync(
			join(dirname(fileURLToPath(import.meta.url)), "AuthPage.tsx"),
			"utf8",
		);
		expect(code).not.toMatch(
			/inputBaseClass|inputOkClass|inputErrClass|fieldBase/,
		);
	});
});
