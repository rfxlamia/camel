export interface ProjectPreset {
	id: "kanban" | "scrum" | "waterfall" | "hybrid";
	/** How the team describes its own way of working. */
	answer: string;
	name: string;
	sprintsEnabled: boolean;
	/** What to do first. Names only tools that exist. */
	steps: readonly [string, string];
	/** Instead of `steps` while sprint planning is on. */
	sprintSteps?: readonly [string, string];
}

const FIRST_SPRINT =
	"Create your first sprint on Planning and move tasks into it.";

/**
 * Starting points for a new project. A preset only fills in settings and is
 * not stored; time estimates start off in all of them.
 */
export const PROJECT_PRESETS: readonly ProjectPreset[] = [
	{
		id: "kanban",
		answer: "Work arrives continuously",
		name: "Kanban",
		sprintsEnabled: false,
		steps: [
			"Add tasks to the Board and pull the next one when you have room.",
			"Review the WIP limits on your columns.",
		],
	},
	{
		id: "scrum",
		answer: "We plan in short cycles",
		name: "Scrum",
		sprintsEnabled: true,
		steps: [
			"Add your tasks to the Board and put the most important ones at the top.",
			"Give the tasks for this cycle an assignee and a due date.",
		],
		sprintSteps: [
			"Add your tasks to the Board and put the most important ones at the top.",
			FIRST_SPRINT,
		],
	},
	{
		id: "waterfall",
		answer: "We schedule phases",
		name: "Waterfall",
		sprintsEnabled: false,
		steps: [
			"Add your phases in the List and give them dates.",
			"Add one-day phases on the Timeline for key dates and check the schedule.",
		],
	},
	{
		id: "hybrid",
		answer: "We combine phases and cycles",
		name: "Hybrid",
		sprintsEnabled: true,
		steps: [
			"Add your phases in the List and check them on the Timeline.",
			"Move the tasks for this cycle forward on the Board.",
		],
		sprintSteps: [
			"Add your phases in the List and check them on the Timeline.",
			FIRST_SPRINT,
		],
	},
];
