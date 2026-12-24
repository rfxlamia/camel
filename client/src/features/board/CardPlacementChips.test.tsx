import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "../../api";
import type { TaskMetadataCatalogs } from "../../shared/TaskMetadataCatalogProvider";
import {
	moveAnswer,
	renderPromptHost,
	serveWorkItems,
	stopServingWorkItems,
} from "../../shared/workItemServer.test-support";
import type { TrackerPhase, TrackerProject } from "../../types";
import { CardPhaseChip } from "./CardPhaseChip";
import { CardProjectChip } from "./CardProjectChip";

const catalogState = vi.hoisted(() => ({
	current: null as unknown as TaskMetadataCatalogs,
}));

const apiMocks = vi.hoisted(() => ({
	createTrackerProject: vi.fn(),
	createTrackerPhase: vi.fn(),
	createTrackerVocabulary: vi.fn(),
}));

vi.mock("../../api", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../../api")>();
	return { ...actual, api: { ...actual.api, ...apiMocks } };
});

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: 7 }),
}));

vi.mock("../../shared/TaskMetadataCatalogProvider", () => ({
	useTaskMetadataCatalogs: () => catalogState.current,
}));

const phase = (id: number, name: string, position: number): TrackerPhase => ({
	id,
	projectId: 12,
	name,
	subtitle: "",
	startDate: null,
	endDate: null,
	position,
	version: 1,
	createdAt: "",
	updatedAt: "",
});

const project = (
	id: number,
	name: string,
	position: number,
	phases: TrackerPhase[] = [],
): TrackerProject => ({
	id,
	name,
	startDate: null,
	endDate: null,
	position,
	version: 1,
	canManage: true,
	phases,
});

const APOLLO = project(12, "Apollo", 2, [
	phase(18, "Build", 2),
	phase(17, "Design", 1),
]);
const ZEUS = project(13, "Zeus", 1);

function setCatalog(entry: TaskMetadataCatalogs["project"]) {
	catalogState.current = {
		assignee: { status: "loading" },
		priority: { status: "loading" },
		label: { status: "loading" },
		status: { status: "loading" },
		project: entry,
		retry: vi.fn(),
	};
}

async function flushFrames() {
	await act(async () => {
		await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
	});
}

const optionNames = () =>
	screen.getAllByRole("option").map((o) => o.textContent?.replace(/\d+$/, ""));

beforeEach(() => {
	for (const mock of Object.values(apiMocks)) mock.mockReset();
});

describe("CardProjectChip", () => {
	beforeEach(() => setCatalog({ status: "ready", items: [APOLLO, ZEUS] }));
	afterEach(() => cleanup());

	it("renders read-only faces without a button", () => {
		render(<CardProjectChip projectId={null} projectName={null} />);
		expect(screen.getByText("No project")).toBeTruthy();
		cleanup();
		render(<CardProjectChip projectId={12} projectName="Apollo" />);
		expect(screen.getByTitle("Project: Apollo")).toBeTruthy();
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("keeps its stored project while a move is asked, and after a no (#478)", async () => {
		const calls = serveWorkItems(() => moveAnswer());
		renderPromptHost(
			<CardProjectChip
				projectId={12}
				projectName="Apollo"
				onChange={(projectId) =>
					api.updateCard(7, 8, { projectId, version: 6 }).catch(() => "error")
				}
			/>,
		);
		const chip = screen.getByRole("button", { name: "Project: Apollo" });
		fireEvent.click(chip);
		fireEvent.click(screen.getByRole("option", { name: /^Zeus/ }));
		await flushFrames();
		await screen.findByRole("dialog", { name: "Move CA-8 to Release?" });
		expect(chip.textContent).toContain("Apollo");
		await act(async () =>
			fireEvent.click(screen.getByRole("button", { name: "Cancel" })),
		);
		expect(calls).toHaveLength(1);
		expect(chip.textContent).toContain("Apollo");
		expect(chip.getAttribute("aria-disabled")).toBeNull();
		expect(document.activeElement).toBe(chip);
		stopServingWorkItems();
	});

	it("opens without reaching the card's handlers", () => {
		const parent = { onClick: vi.fn(), onPointerDown: vi.fn() };
		render(
			<div onClick={parent.onClick} onPointerDown={parent.onPointerDown}>
				<CardProjectChip
					projectId={null}
					projectName={null}
					onChange={vi.fn()}
				/>
			</div>,
		);
		const chip = screen.getByRole("button", { name: "Project: none" });
		fireEvent.pointerDown(chip);
		fireEvent.click(chip);
		expect(screen.getByRole("dialog", { name: "Project" })).toBeTruthy();
		expect(parent.onClick).not.toHaveBeenCalled();
		expect(parent.onPointerDown).not.toHaveBeenCalled();
	});

	it("closes on a second press of the chip and reopens on a third (#286)", async () => {
		const onChange = vi.fn();
		render(
			<CardProjectChip
				projectId={null}
				projectName={null}
				onChange={onChange}
			/>,
		);
		const chip = screen.getByRole("button", { name: "Project: none" });
		const press = () => {
			fireEvent.mouseDown(chip);
			fireEvent.click(chip);
		};
		press();
		expect(screen.getByRole("dialog", { name: "Project" })).toBeTruthy();
		expect(chip.getAttribute("aria-expanded")).toBe("true");
		await flushFrames();
		press();
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(chip.getAttribute("aria-expanded")).toBe("false");
		await flushFrames();
		expect(document.activeElement).toBe(chip);
		expect(onChange).not.toHaveBeenCalled();
		press();
		expect(screen.getByRole("dialog", { name: "Project" })).toBeTruthy();
	});

	it("lists No project first, then projects by position", () => {
		render(
			<CardProjectChip
				projectId={12}
				projectName="Apollo"
				onChange={vi.fn()}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Project: Apollo" }));
		expect(optionNames()).toEqual(["No project", "Zeus", "Apollo"]);
	});

	it("saves a picked project at once and returns focus", async () => {
		const onChange = vi.fn().mockResolvedValue("saved");
		render(
			<CardProjectChip
				projectId={null}
				projectName={null}
				onChange={onChange}
			/>,
		);
		const chip = screen.getByRole("button", { name: "Project: none" });
		fireEvent.click(chip);
		await act(async () => {
			fireEvent.click(screen.getByRole("option", { name: /Zeus/ }));
		});
		expect(onChange).toHaveBeenCalledWith(13);
		expect(screen.queryByRole("dialog")).toBeNull();
		await flushFrames();
		expect(document.activeElement).toBe(chip);
	});

	it("locks the chip while a save is in flight", async () => {
		let resolveSave: (v: string) => void = () => {};
		const onChange = vi.fn(
			() => new Promise<string>((resolve) => (resolveSave = resolve)),
		);
		render(
			<CardProjectChip
				projectId={12}
				projectName="Apollo"
				onChange={onChange}
			/>,
		);
		const chip = screen.getByRole("button", { name: "Project: Apollo" });
		fireEvent.click(chip);
		fireEvent.click(screen.getByRole("option", { name: /No project/ }));
		expect(onChange).toHaveBeenCalledWith(null);
		expect(chip.getAttribute("aria-disabled")).toBe("true");
		fireEvent.click(chip);
		expect(screen.queryByRole("dialog")).toBeNull();
		await act(async () => resolveSave("saved"));
		expect(chip.getAttribute("aria-disabled")).toBeNull();
	});

	it("closes without saving when the current project is picked", async () => {
		const onChange = vi.fn();
		render(
			<CardProjectChip
				projectId={12}
				projectName="Apollo"
				onChange={onChange}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Project: Apollo" }));
		await act(async () => {
			fireEvent.click(screen.getByRole("option", { name: /Apollo/ }));
		});
		expect(onChange).not.toHaveBeenCalled();
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("closes on Escape and returns focus to the chip", async () => {
		const onChange = vi.fn();
		render(
			<CardProjectChip
				projectId={null}
				projectName={null}
				onChange={onChange}
			/>,
		);
		const chip = screen.getByRole("button", { name: "Project: none" });
		fireEvent.click(chip);
		fireEvent.keyDown(document, { key: "Escape" });
		expect(screen.queryByRole("dialog")).toBeNull();
		await flushFrames();
		expect(document.activeElement).toBe(chip);
		expect(onChange).not.toHaveBeenCalled();
	});

	it("keeps a project the catalog no longer lists", () => {
		setCatalog({ status: "empty" });
		render(
			<CardProjectChip
				projectId={40}
				projectName="Retired"
				onChange={vi.fn()}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Project: Retired" }));
		expect(
			screen
				.getByRole("option", { name: /Retired/ })
				.getAttribute("aria-selected"),
		).toBe("true");
	});
	it("creates a typed project and puts the card in it", async () => {
		setCatalog({ status: "empty" });
		apiMocks.createTrackerProject.mockResolvedValue(
			project(30, "Hermes", 1024),
		);
		const onChange = vi.fn().mockResolvedValue("saved");
		render(
			<CardProjectChip
				projectId={null}
				projectName={null}
				onChange={onChange}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Project: none" }));
		fireEvent.change(
			screen.getByRole("combobox", { name: "Set project or create new" }),
			{
				target: { value: "Hermes" },
			},
		);
		await act(async () => {
			fireEvent.click(
				screen.getByRole("option", { name: 'Create project "Hermes"' }),
			);
		});
		expect(apiMocks.createTrackerProject).toHaveBeenCalledWith(7, {
			name: "Hermes",
		});
		expect(catalogState.current.retry).toHaveBeenCalledWith("project", {
			silent: true,
		});
		expect(onChange).toHaveBeenCalledWith(30);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("offers no create row for an existing project name", () => {
		render(
			<CardProjectChip
				projectId={null}
				projectName={null}
				onChange={vi.fn()}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Project: none" }));
		fireEvent.change(
			screen.getByRole("combobox", { name: "Set project or create new" }),
			{
				target: { value: "zeus" },
			},
		);
		expect(screen.queryByRole("option", { name: /Create project/ })).toBeNull();
	});
});

describe("CardPhaseChip", () => {
	beforeEach(() => setCatalog({ status: "ready", items: [APOLLO, ZEUS] }));
	afterEach(() => cleanup());

	it("renders a read-only No phase face", () => {
		render(<CardPhaseChip projectId={12} phaseId={null} phaseName={null} />);
		expect(screen.getByText("No phase")).toBeTruthy();
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("lists only the card project's phases by position", () => {
		render(
			<CardPhaseChip
				projectId={12}
				phaseId={null}
				phaseName={null}
				onChange={vi.fn()}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Phase: none" }));
		expect(optionNames()).toEqual(["No phase", "Design", "Build"]);
	});

	it("offers only No phase for a project without phases", () => {
		render(
			<CardPhaseChip
				projectId={13}
				phaseId={null}
				phaseName={null}
				onChange={vi.fn()}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Phase: none" }));
		expect(optionNames()).toEqual(["No phase"]);
	});

	it("saves a picked phase at once", async () => {
		const onChange = vi.fn().mockResolvedValue("saved");
		render(
			<CardPhaseChip
				projectId={12}
				phaseId={17}
				phaseName="Design"
				onChange={onChange}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Phase: Design" }));
		await act(async () => {
			fireEvent.click(screen.getByRole("option", { name: /Build/ }));
		});
		expect(onChange).toHaveBeenCalledWith(18);
	});

	it("keeps a phase the catalog no longer lists", () => {
		render(
			<CardPhaseChip
				projectId={12}
				phaseId={99}
				phaseName="Old phase"
				onChange={vi.fn()}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Phase: Old phase" }));
		expect(
			screen
				.getByRole("option", { name: /Old phase/ })
				.getAttribute("aria-selected"),
		).toBe("true");
	});

	it("shows loading and failed catalog states", () => {
		setCatalog({ status: "loading" });
		render(
			<CardPhaseChip
				projectId={12}
				phaseId={null}
				phaseName={null}
				onChange={vi.fn()}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Phase: none" }));
		expect(screen.getByText("Loading phases…")).toBeTruthy();
		cleanup();
		setCatalog({ status: "failed", error: "boom" });
		render(
			<CardPhaseChip
				projectId={12}
				phaseId={null}
				phaseName={null}
				onChange={vi.fn()}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Phase: none" }));
		fireEvent.click(screen.getByRole("button", { name: "Retry" }));
		expect(catalogState.current.retry).toHaveBeenCalledWith("project");
	});

	it("creates a typed phase under the card's project", async () => {
		apiMocks.createTrackerPhase.mockResolvedValue(phase(40, "Launch", 3));
		const onChange = vi.fn().mockResolvedValue("saved");
		render(
			<CardPhaseChip
				projectId={12}
				phaseId={null}
				phaseName={null}
				onChange={onChange}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Phase: none" }));
		fireEvent.change(
			screen.getByRole("combobox", { name: "Set phase or create new" }),
			{
				target: { value: "Launch" },
			},
		);
		await act(async () => {
			fireEvent.click(
				screen.getByRole("option", { name: 'Create phase "Launch"' }),
			);
		});
		expect(apiMocks.createTrackerPhase).toHaveBeenCalledWith(7, 12, {
			name: "Launch",
		});
		expect(onChange).toHaveBeenCalledWith(40);
	});

	it("offers no phase create when the card's project is not listed", () => {
		render(
			<CardPhaseChip
				projectId={77}
				phaseId={null}
				phaseName={null}
				onChange={vi.fn()}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Phase: none" }));
		fireEvent.change(screen.getByRole("combobox", { name: "Set phase" }), {
			target: { value: "Launch" },
		});
		expect(screen.queryByRole("option", { name: /Create phase/ })).toBeNull();
	});

	it("offers a member the existing phases but no phase create", async () => {
		setCatalog({
			status: "ready",
			items: [{ ...APOLLO, canManage: false }, ZEUS],
		});
		const onChange = vi.fn().mockResolvedValue(undefined);
		render(
			<CardPhaseChip
				projectId={12}
				phaseId={null}
				phaseName={null}
				onChange={onChange}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Phase: none" }));
		const search = screen.getByRole("combobox", { name: "Set phase" });
		fireEvent.change(search, { target: { value: "Launch" } });
		expect(screen.queryByRole("option", { name: /Create phase/ })).toBeNull();
		fireEvent.change(search, { target: { value: "Design" } });
		await act(async () => {
			fireEvent.click(screen.getByRole("option", { name: /Design/ }));
		});
		expect(onChange).toHaveBeenCalledWith(17);
	});

	it("says why a phase create was refused and reloads the projects", async () => {
		const reason = "Only managers can change this project's phases.";
		apiMocks.createTrackerPhase.mockRejectedValue(new ApiError(reason, 403));
		// The reloaded catalog no longer lets this person add phases.
		const retry = vi.fn(() =>
			setCatalog({
				status: "ready",
				items: [{ ...APOLLO, canManage: false }, ZEUS],
			}),
		);
		catalogState.current.retry = retry;
		const chip = () => (
			<CardPhaseChip
				projectId={12}
				phaseId={null}
				phaseName={null}
				onChange={vi.fn()}
			/>
		);
		const view = render(chip());
		fireEvent.click(screen.getByRole("button", { name: "Phase: none" }));
		fireEvent.change(
			screen.getByRole("combobox", { name: "Set phase or create new" }),
			{ target: { value: "Launch" } },
		);
		await act(async () => {
			fireEvent.click(
				screen.getByRole("option", { name: 'Create phase "Launch"' }),
			);
		});
		expect(retry).toHaveBeenCalledExactlyOnceWith("project", { silent: true });
		view.rerender(chip());
		expect(screen.getByRole("alert").textContent).toBe(reason);
		const search = screen.getByRole("combobox", { name: "Set phase" });
		expect((search as HTMLInputElement).value).toBe("Launch");
		expect(screen.queryByRole("option", { name: /Create phase/ })).toBeNull();
	});
});
