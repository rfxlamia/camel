// #472 (AC6): the delete dialog of a customized project. Real API client and
// prompt host.
import {
	act,
	cleanup,
	fireEvent,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	renderPromptHost,
	serveWorkItems,
	stopServingWorkItems,
} from "../../shared/workItemServer.test-support";
import { ProjectDeleteDialog } from "./ProjectDeleteDialog";
import { useTrackerProjectActions } from "./useTrackerProjectActions";

const navigate = vi.fn();
const showRefusal = vi.fn();

afterEach(() => {
	cleanup();
	stopServingWorkItems();
	navigate.mockReset();
});

const column = (id: number, title: string, status: string) => ({
	id,
	title,
	status,
});
const deletion = (token: string) => ({
	token,
	columns: {
		destinations: [column(1, "To do", "To Do"), column(2, "Done", "Done")],
		rows: [
			{ from: column(11, "Working", "In Progress"), cards: 2, suggested: null },
		],
	},
});

function Page() {
	const actions = useTrackerProjectActions({
		workspaceId: 7,
		project: { id: 3 } as never,
		navigate,
		showToast: (message: string) => {
			document.body.dataset.toast = message;
		},
		showRefusal,
	} as never);
	return (
		<ProjectDeleteDialog
			workspaceId={7}
			projectId={3}
			description="2 tasks will be released"
			onConfirm={actions.confirmDeleteProject}
			onCancel={() => {}}
		/>
	);
}

const button = () =>
	screen.getByRole<HTMLButtonElement>("button", { name: "Delete" });
const choose = async (value: string) => {
	const select = await screen.findByRole("combobox", { name: "Working (2)" });
	await act(async () => {
		fireEvent.change(select, { target: { value } });
	});
};
const press = () => act(async () => fireEvent.click(button()));

describe("deleting a customized project", () => {
	it("needs a column per source column and sends the choices", async () => {
		const calls = serveWorkItems(({ method }) =>
			method === "GET" ? { body: deletion("t1") } : { status: 204, body: null },
		);
		renderPromptHost(<Page />);
		await screen.findByRole("combobox");
		expect(button().disabled).toBe(true);
		await choose("1");
		await press();

		expect(calls.at(-1)).toMatchObject({
			method: "DELETE",
			body: { confirm: "t1", moveColumns: [{ from: 11, to: 1 }] },
		});
		expect(navigate).toHaveBeenCalledWith("/projects");
	});

	it("preselects the column the preview suggests", async () => {
		const { columns, token } = deletion("t1");
		const calls = serveWorkItems(({ method }) =>
			method === "GET"
				? {
						body: {
							token,
							columns: {
								...columns,
								rows: [{ ...columns.rows[0], suggested: 2 }],
							},
						},
					}
				: { status: 204, body: null },
		);
		renderPromptHost(<Page />);
		const select = await screen.findByRole<HTMLSelectElement>("combobox", {
			name: "Working (2)",
		});
		expect(select.value).toBe("2");
		await press();
		expect(calls.at(-1)).toMatchObject({
			body: { confirm: "t1", moveColumns: [{ from: 11, to: 2 }] },
		});
	});

	it("reads an outdated preview again", async () => {
		let reads = 0;
		serveWorkItems(({ method }) => {
			if (method === "GET") return { body: deletion(`t${++reads}`) };
			return {
				status: 409,
				body: { error: "Choose", code: "project_delete" },
			};
		});
		renderPromptHost(<Page />);
		await choose("1");
		await press();

		await waitFor(() => expect(reads).toBe(2));
		expect(screen.getByRole("alert").textContent).toContain("changed");
		expect(button().disabled).toBe(true);
		expect(navigate).not.toHaveBeenCalled();
	});

	it("shows why a move is refused and stays open", async () => {
		serveWorkItems(({ method }) =>
			method === "GET"
				? { body: deletion("t1") }
				: {
						status: 409,
						body: {
							error: '"To do" holds at most 1 tasks. Nothing was changed.',
							code: "wip_limit_reached",
						},
					},
		);
		renderPromptHost(<Page />);
		await choose("1");
		await press();

		await waitFor(() =>
			expect(document.body.dataset.toast).toContain("holds at most 1"),
		);
		expect(screen.getByRole("dialog")).toBeTruthy();
		expect(navigate).not.toHaveBeenCalled();
	});

	it("shows no columns for a project on the workspace's ones", async () => {
		const calls = serveWorkItems(({ method }) =>
			method === "GET" ? { body: { token: "" } } : { status: 204, body: null },
		);
		renderPromptHost(<Page />);
		await waitFor(() => expect(button().disabled).toBe(false));
		expect(screen.queryByRole("combobox")).toBeNull();
		await press();
		expect(calls.at(-1)).toMatchObject({ method: "DELETE", body: {} });
	});
});
