import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { StrictMode, useState } from "react";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

const { stuckNavigate } = vi.hoisted(() => ({
	stuckNavigate: { now: false },
}));
vi.mock("react-router", async (importOriginal) => {
	const actual = await importOriginal<typeof import("react-router")>();
	return {
		...actual,
		useNavigate: () => {
			const navigate = actual.useNavigate();
			return stuckNavigate.now ? () => {} : navigate;
		},
	};
});

import { useProjectPanel } from "./useProjectPanel";

function Panel({
	projectId,
	available,
}: {
	projectId: number;
	available: boolean;
}) {
	const { panel, showPanel } = useProjectPanel(projectId, available);
	return (
		<>
			<p data-testid="panel">{panel ?? "none"}</p>
			<button type="button" onClick={() => showPanel(null)}>
				end
			</button>
		</>
	);
}

/** Stands in for the page: the project comes from the path. */
function Host({ available: initial = true }: { available?: boolean }) {
	const [available, setAvailable] = useState(initial);
	const [mount, setMount] = useState(0);
	const location = useLocation();
	const navigate = useNavigate();
	return (
		<>
			<Panel
				key={mount}
				projectId={Number(location.pathname.split("/")[2])}
				available={available}
			/>
			<p data-testid="entry">
				{location.pathname + location.search + location.hash}{" "}
				{JSON.stringify(location.state)}
			</p>
			<button type="button" onClick={() => setAvailable(true)}>
				load
			</button>
			<button type="button" onClick={() => setMount((n) => n + 1)}>
				reload
			</button>
			<button type="button" onClick={() => navigate("/projects/2")}>
				other project
			</button>
		</>
	);
}

const start = (state: unknown, available = true) =>
	render(
		<StrictMode>
			<MemoryRouter
				initialEntries={[
					{ pathname: "/projects/1", search: "?view=board", hash: "#x", state },
				]}
			>
				<Host available={available} />
			</MemoryRouter>
		</StrictMode>,
	);
const panel = () => screen.getByTestId("panel").textContent;
const click = (name: string) =>
	fireEvent.click(screen.getByRole("button", { name }));
const settle = () => act(() => new Promise((done) => setTimeout(done, 10)));

afterEach(() => {
	stuckNavigate.now = false;
	cleanup();
});

describe("useProjectPanel tour request", () => {
	it("opens the tour once and forgets the request", async () => {
		start({ tour: true });
		await waitFor(() => expect(panel()).toBe("tour"));
		await waitFor(() =>
			expect(screen.getByTestId("entry").textContent).toBe(
				"/projects/1?view=board#x null",
			),
		);
		expect(panel()).toBe("tour");

		click("end");
		await settle();
		expect(panel()).toBe("none");
		// A page reload keeps the history entry and mounts the page again.
		click("reload");
		await settle();
		expect(panel()).toBe("none");
	});

	it("waits until the project is available", async () => {
		start({ tour: true }, false);
		await settle();
		expect(panel()).toBe("none");
		click("load");
		await waitFor(() => expect(panel()).toBe("tour"));
	});

	it("does not carry a pending request to another project", async () => {
		start({ tour: true }, false);
		click("other project");
		click("load");
		await settle();
		expect(panel()).toBe("none");
	});

	it("does not reopen while the request is still on the history entry", async () => {
		stuckNavigate.now = true;
		start({ tour: true });
		await waitFor(() => expect(panel()).toBe("tour"));
		click("end");
		await settle();
		expect(panel()).toBe("none");
	});

	it.each([
		null,
		{},
		{ tour: "yes" },
	])("opens nothing for %j", async (state) => {
		start(state);
		await settle();
		expect(panel()).toBe("none");
	});
});
