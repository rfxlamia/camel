import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { expect, it } from "vitest";
import LegacyTaskRedirect from "./LegacyTaskRedirect";

function Location() {
	const { pathname, search, hash } = useLocation();
	return <output>{pathname + search + hash}</output>;
}

it("opens an old task link in the drawer over the Board, with its hash", () => {
	render(
		<MemoryRouter initialEntries={["/tracker/R%26D-1#estimate"]}>
			<Routes>
				<Route path="/tracker/:key" element={<LegacyTaskRedirect />} />
				<Route path="*" element={<Location />} />
			</Routes>
		</MemoryRouter>,
	);
	expect(screen.getByRole("status").textContent).toBe(
		"/board?task=R%26D-1#estimate",
	);
});
