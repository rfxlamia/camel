// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import LegacyProjectRedirect from "./LegacyProjectRedirect";

function Location() {
	const { pathname, search, hash } = useLocation();
	return <p data-testid="location">{`${pathname}${search}${hash}`}</p>;
}

function renderAt(entry: string) {
	return render(
		<MemoryRouter initialEntries={[entry]}>
			<Routes>
				<Route
					path="/tracker/p/:projectId"
					element={<LegacyProjectRedirect />}
				/>
				<Route path="/projects/:projectId" element={<Location />} />
			</Routes>
		</MemoryRouter>,
	);
}

afterEach(cleanup);

describe("LegacyProjectRedirect", () => {
	it("moves an old project link to /projects/:id", () => {
		renderAt("/tracker/p/7");
		expect(screen.getByTestId("location").textContent).toBe("/projects/7");
	});

	it("keeps the query string and hash, so ?view=timeline survives", () => {
		renderAt("/tracker/p/7?view=timeline#phase-2");
		expect(screen.getByTestId("location").textContent).toBe(
			"/projects/7?view=timeline#phase-2",
		);
	});
});
