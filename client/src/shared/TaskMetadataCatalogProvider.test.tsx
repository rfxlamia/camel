import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
	TrackerProject,
	TrackerVocabulary,
	WorkspaceMember,
} from "../types";
import {
	TaskMetadataCatalogProvider,
	useTaskMetadataCatalogs,
} from "./TaskMetadataCatalogProvider";
import { getBoardTaskFieldDefinitions } from "./taskFieldDefinitions";

const {
	mockGetWorkspaceMembers,
	mockListTrackerVocabularies,
	mockListTrackerProjects,
} = vi.hoisted(() => ({
	mockGetWorkspaceMembers: vi.fn(),
	mockListTrackerVocabularies: vi.fn(),
	mockListTrackerProjects: vi.fn(),
}));

vi.mock("../api", () => ({
	api: {
		getWorkspaceMembers: (...args: unknown[]) =>
			mockGetWorkspaceMembers(...args),
		listTrackerVocabularies: (...args: unknown[]) =>
			mockListTrackerVocabularies(...args),
		listTrackerProjects: (...args: unknown[]) =>
			mockListTrackerProjects(...args),
	},
}));

const members: WorkspaceMember[] = [
	{ userId: 1, username: "rafi", displayName: "Rafi", role: "member" },
];
const priorities: TrackerVocabulary[] = [
	{
		id: 10,
		kind: "priority",
		name: "High",
		position: 1,
		colour: "#f00",
	},
];
const projects: TrackerProject[] = [
	{
		id: 1,
		name: "Alpha",
		startDate: null,
		endDate: null,
		position: 1,
		version: 1,
		phases: [
			{
				id: 9,
				name: "Build",
				projectId: 1,
				position: 1,
				version: 1,
				subtitle: "",
				startDate: null,
				endDate: null,
				createdAt: "2026-01-01T00:00:00.000Z",
				updatedAt: "2026-01-01T00:00:00.000Z",
			},
		],
	},
];

function CatalogConsumer({
	onReady,
}: {
	onReady?: (value: ReturnType<typeof useTaskMetadataCatalogs>) => void;
}) {
	const catalogs = useTaskMetadataCatalogs();
	onReady?.(catalogs);
	const fields = getBoardTaskFieldDefinitions(catalogs);
	return (
		<div>
			<ul aria-label="Task fields">
				{fields.map((field) => (
					<li key={field.id}>
						<span data-testid={`field-${field.id}`}>{field.label}</span>
						<span data-testid={`state-${field.id}`}>{field.catalogState}</span>
						{field.errorMessage ? (
							<span data-testid={`error-${field.id}`}>
								{field.errorMessage}
							</span>
						) : null}
						{field.onRetry ? (
							<button type="button" onClick={field.onRetry}>
								Retry {field.label}
							</button>
						) : null}
						{field.allowsCreate ? (
							<span data-testid={`create-${field.id}`}>can-create</span>
						) : null}
					</li>
				))}
			</ul>
			<button type="button">Create</button>
		</div>
	);
}

function renderProvider(
	workspaceId = 7,
	extra?: {
		onReady?: (value: ReturnType<typeof useTaskMetadataCatalogs>) => void;
	},
) {
	return render(
		<TaskMetadataCatalogProvider workspaceId={workspaceId}>
			<CatalogConsumer onReady={extra?.onReady} />
		</TaskMetadataCatalogProvider>,
	);
}

function mockReadyCatalogs() {
	mockGetWorkspaceMembers.mockResolvedValue({ members });
	mockListTrackerVocabularies.mockImplementation(
		(_workspaceId: number, kind: string) => {
			if (kind === "priority") return Promise.resolve(priorities);
			if (kind === "label") return Promise.resolve([]);
			if (kind === "status") return Promise.resolve([]);
			return Promise.resolve([]);
		},
	);
	mockListTrackerProjects.mockResolvedValue(projects);
}

describe("TaskMetadataCatalogProvider", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockReadyCatalogs();
	});

	afterEach(() => cleanup());

	it("Continue when one catalog fails", async () => {
		mockGetWorkspaceMembers.mockRejectedValue(
			new Error("Assignee catalog failed"),
		);

		renderProvider();

		await waitFor(() => {
			expect(screen.getByTestId("state-priorityId").textContent).toBe("ready");
		});
		expect(screen.getByTestId("state-assigneeIds").textContent).toBe("failed");
		expect(screen.getByTestId("error-assigneeIds").textContent).toMatch(
			/assignee/i,
		);
		expect(screen.getByRole("button", { name: "Retry Assignee" })).toBeTruthy();
		expect(screen.getByRole("button", { name: "Create" })).toBeTruthy();

		mockGetWorkspaceMembers.mockResolvedValue({ members });
		fireEvent.click(screen.getByRole("button", { name: "Retry Assignee" }));

		await waitFor(() => {
			expect(screen.getByTestId("state-assigneeIds").textContent).toBe("ready");
		});

		expect(mockGetWorkspaceMembers).toHaveBeenCalledTimes(2);
		expect(mockListTrackerVocabularies).toHaveBeenCalledTimes(3);
	});

	it("Distinguish loading, empty, and failed catalogs", async () => {
		let resolveAssignee: (value: { members: WorkspaceMember[] }) => void =
			() => {};
		const assigneePending = new Promise<{ members: WorkspaceMember[] }>(
			(resolve) => {
				resolveAssignee = resolve;
			},
		);
		mockGetWorkspaceMembers.mockReturnValue(assigneePending);
		mockListTrackerVocabularies.mockImplementation(
			(_workspaceId: number, kind: string) => {
				if (kind === "priority") return Promise.resolve([]);
				if (kind === "label") return Promise.reject(new Error("Labels failed"));
				return Promise.resolve([]);
			},
		);

		renderProvider();

		expect(screen.getByTestId("state-assigneeIds").textContent).toBe("loading");
		expect(screen.getByTestId("state-priorityId").textContent).toBe("loading");
		expect(screen.getByTestId("state-labelIds").textContent).toBe("loading");

		await waitFor(() => {
			expect(screen.getByTestId("state-priorityId").textContent).toBe("empty");
		});
		expect(screen.getByTestId("state-labelIds").textContent).toBe("failed");
		expect(screen.queryByTestId("create-priorityId")).toBeNull();
		expect(screen.queryByTestId("create-labelIds")).toBeNull();

		resolveAssignee({ members });
		await waitFor(() => {
			expect(screen.getByTestId("state-assigneeIds").textContent).toBe("ready");
		});
	});

	it("deduplicates workspace catalog requests", async () => {
		function CatalogConsumerProbe({ testId }: { testId: string }) {
			const catalogs = useTaskMetadataCatalogs();
			const fields = getBoardTaskFieldDefinitions(catalogs);
			return <span data-testid={testId}>{fields.length}</span>;
		}

		const { rerender } = render(
			<TaskMetadataCatalogProvider workspaceId={7}>
				<CatalogConsumerProbe testId="consumer-a" />
				<CatalogConsumerProbe testId="consumer-b" />
			</TaskMetadataCatalogProvider>,
		);

		await waitFor(() => {
			expect(screen.getByTestId("consumer-a").textContent).toBe("6");
			expect(screen.getByTestId("consumer-b").textContent).toBe("6");
		});

		expect(mockGetWorkspaceMembers).toHaveBeenCalledTimes(1);
		expect(mockListTrackerProjects).toHaveBeenCalledTimes(1);
		expect(
			mockListTrackerVocabularies.mock.calls.filter(
				([, kind]) => kind === "priority",
			),
		).toHaveLength(1);
		expect(
			mockListTrackerVocabularies.mock.calls.filter(
				([, kind]) => kind === "label",
			),
		).toHaveLength(1);
		expect(
			mockListTrackerVocabularies.mock.calls.filter(
				([, kind]) => kind === "status",
			),
		).toHaveLength(1);

		rerender(
			<TaskMetadataCatalogProvider workspaceId={9}>
				<CatalogConsumerProbe testId="consumer-a" />
				<CatalogConsumerProbe testId="consumer-b" />
			</TaskMetadataCatalogProvider>,
		);

		await waitFor(() => {
			expect(mockGetWorkspaceMembers).toHaveBeenCalledTimes(2);
		});
		expect(mockGetWorkspaceMembers).toHaveBeenNthCalledWith(1, 7);
		expect(mockGetWorkspaceMembers).toHaveBeenNthCalledWith(2, 9);
		expect(mockListTrackerProjects).toHaveBeenCalledTimes(2);
		expect(mockListTrackerProjects).toHaveBeenNthCalledWith(1, 7);
		expect(mockListTrackerProjects).toHaveBeenNthCalledWith(2, 9);
	});

	it("ignores stale workspace catalog responses after workspace switch", async () => {
		const ws7Members: WorkspaceMember[] = [
			{
				userId: 1,
				username: "ws7",
				displayName: "Workspace 7",
				role: "member",
			},
		];
		const ws9Members: WorkspaceMember[] = [
			{
				userId: 2,
				username: "ws9",
				displayName: "Workspace 9",
				role: "member",
			},
		];
		let resolveWs7Members: (value: { members: WorkspaceMember[] }) => void =
			() => {};
		const ws7MembersPending = new Promise<{ members: WorkspaceMember[] }>(
			(resolve) => {
				resolveWs7Members = resolve;
			},
		);

		mockGetWorkspaceMembers.mockImplementation((workspaceId: number) => {
			if (workspaceId === 7) return ws7MembersPending;
			return Promise.resolve({ members: ws9Members });
		});

		function AssigneeProbe() {
			const catalogs = useTaskMetadataCatalogs();
			const assignee = catalogs.assignee;
			if (assignee.status !== "ready") {
				return <span data-testid="assignee-status">{assignee.status}</span>;
			}
			return (
				<span data-testid="assignee-ids">
					{assignee.items.map((member) => member.userId).join(",")}
				</span>
			);
		}

		const { rerender } = render(
			<TaskMetadataCatalogProvider workspaceId={7}>
				<AssigneeProbe />
			</TaskMetadataCatalogProvider>,
		);

		rerender(
			<TaskMetadataCatalogProvider workspaceId={9}>
				<AssigneeProbe />
			</TaskMetadataCatalogProvider>,
		);

		await waitFor(() => {
			expect(screen.getByTestId("assignee-ids").textContent).toBe("2");
		});

		resolveWs7Members({ members: ws7Members });
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(screen.getByTestId("assignee-ids").textContent).toBe("2");
	});

	it("refreshes silently: keeps the list while loading and on failure", async () => {
		let latest: ReturnType<typeof useTaskMetadataCatalogs> | null = null;
		renderProvider(7, { onReady: (value) => (latest = value) });
		await waitFor(() => {
			expect(screen.getByTestId("state-priorityId").textContent).toBe("ready");
		});

		let rejectReload: (error: Error) => void = () => {};
		mockListTrackerVocabularies.mockImplementation(
			() =>
				new Promise((_resolve, reject) => {
					rejectReload = reject;
				}),
		);
		await act(async () => {
			latest?.retry("priority", { silent: true });
		});
		expect(screen.getByTestId("state-priorityId").textContent).toBe("ready");

		await act(async () => {
			rejectReload(new Error("network down"));
		});
		expect(screen.getByTestId("state-priorityId").textContent).toBe("ready");
	});

	it("applies a silent refresh once it lands", async () => {
		let latest: ReturnType<typeof useTaskMetadataCatalogs> | null = null;
		renderProvider(7, { onReady: (value) => (latest = value) });
		await waitFor(() => {
			expect(screen.getByTestId("state-projectId").textContent).toBe("ready");
		});
		mockListTrackerProjects.mockResolvedValue([]);
		await act(async () => {
			latest?.retry("project", { silent: true });
		});
		await waitFor(() => {
			expect(screen.getByTestId("state-projectId").textContent).toBe("empty");
		});
	});

	describe("overlapping project requests", () => {
		type Pending = {
			resolve: (rows: TrackerProject[]) => void;
			reject: (error: Error) => void;
		};
		let pending: Pending[];
		let latest: ReturnType<typeof useTaskMetadataCatalogs>;
		/** The project entry's status on every render. */
		const renders: string[] = [];

		const named = (name: string) => [{ ...projects[0]!, name }];
		const refresh = () =>
			act(async () => latest.retry("project", { silent: true }));
		const resolve = (index: number, name: string) =>
			act(async () => pending[index]!.resolve(named(name)));
		const reject = (index: number) =>
			act(async () => pending[index]!.reject(new Error("Offline")));
		const shown = () =>
			latest.project.status === "ready"
				? latest.project.items[0]?.name
				: latest.project.status;
		const ui = (workspaceId: number | null) => (
			<TaskMetadataCatalogProvider workspaceId={workspaceId}>
				<CatalogConsumer
					onReady={(value) => {
						latest = value;
						renders.push(value.project.status);
					}}
				/>
			</TaskMetadataCatalogProvider>
		);
		const mount = async () => {
			let result!: ReturnType<typeof render>;
			await act(async () => {
				result = render(ui(7));
			});
			return (workspaceId: number | null) =>
				act(async () => result.rerender(ui(workspaceId)));
		};

		beforeEach(() => {
			pending = [];
			mockListTrackerProjects.mockImplementation(
				() =>
					new Promise((resolve, reject) => pending.push({ resolve, reject })),
			);
		});

		it("never lets an older response replace a newer one", async () => {
			await mount();
			await refresh();
			await resolve(1, "New");
			await resolve(0, "Old");
			expect(shown()).toBe("New");
		});

		it("shows each response in turn while newer requests keep starting", async () => {
			await mount();
			await refresh();
			await refresh();
			await resolve(0, "First");
			expect(shown()).toBe("First");
			await resolve(1, "Second");
			expect(shown()).toBe("Second");
		});

		it("reports a silent failure while nothing has loaded yet", async () => {
			await mount();
			await refresh();
			await reject(1);
			expect(shown()).toBe("failed");
			await resolve(0, "First");
			expect(shown()).toBe("First");
		});

		it("drops a response from before a workspace change", async () => {
			const switchTo = await mount();
			await switchTo(null);
			await resolve(0, "Before");
			expect(shown()).toBe("loading");
			await switchTo(7);
			await resolve(1, "After");
			expect(shown()).toBe("After");
		});

		it("ignores a refresh asked for by the previous workspace", async () => {
			const switchTo = await mount();
			const { retry } = latest;
			await switchTo(8);
			await act(async () => retry("project", { silent: true }));
			expect(pending).toHaveLength(2);
			await resolve(1, "Eight");
			expect(shown()).toBe("Eight");
		});

		it("never shows one workspace's list in another, even for one render", async () => {
			const switchTo = await mount();
			await resolve(0, "Seven");
			renders.length = 0;
			await switchTo(8);
			expect(new Set(renders)).toEqual(new Set(["loading"]));
		});
	});
});
