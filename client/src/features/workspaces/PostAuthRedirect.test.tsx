import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { InviteSignedOutPage } from "./InviteSignedOutPage";
import { PostAuthRedirect } from "./PostAuthRedirect";
import { peekPendingInvite, savePendingInvite } from "./pendingInvite";

const TOKEN = "c".repeat(43);

function Where() {
	return <div data-testid="where">{useLocation().pathname}</div>;
}

function renderAt(path: string) {
	return render(
		<MemoryRouter initialEntries={[path]}>
			<Routes>
				<Route path="/invite/:token" element={<Where />} />
				<Route path="/board" element={<Where />} />
				<Route path="*" element={<PostAuthRedirect />} />
			</Routes>
		</MemoryRouter>,
	);
}

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe("PostAuthRedirect", () => {
	it.each(["/", "/login", "/signup"])("sends %s to the waiting invite", (p) => {
		savePendingInvite(TOKEN);
		renderAt(p);
		expect(screen.getByTestId("where").textContent).toBe(`/invite/${TOKEN}`);
	});

	it("sends sign-in entry points to the board when nothing is waiting", () => {
		renderAt("/login");
		expect(screen.getByTestId("where").textContent).toBe("/board");
	});

	it("does not hijack a mistyped URL", () => {
		savePendingInvite(TOKEN);
		renderAt("/nope");
		expect(screen.getByTestId("where").textContent).toBe("/board");
	});

	it("does not consume the token (StrictMode safe)", () => {
		savePendingInvite(TOKEN);
		renderAt("/");
		expect(peekPendingInvite()).toBe(TOKEN);
	});
});

describe("InviteSignedOutPage", () => {
	it("remembers the token and links to sign in and sign up", () => {
		render(
			<MemoryRouter initialEntries={[`/invite/${TOKEN}`]}>
				<Routes>
					<Route path="/invite/:token" element={<InviteSignedOutPage />} />
				</Routes>
			</MemoryRouter>,
		);
		expect(peekPendingInvite()).toBe(TOKEN);
		expect(screen.getByRole("link", { name: "Sign in" })).toBeTruthy();
		expect(screen.getByRole("link", { name: "Create account" })).toBeTruthy();
	});
});
