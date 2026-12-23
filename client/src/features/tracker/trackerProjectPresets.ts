export interface ProjectPreset {
	id: "kanban" | "scrum" | "waterfall" | "hybrid";
	/** How the team describes its own way of working. */
	answer: string;
	name: string;
	sprintsEnabled: boolean;
}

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
	},
	{
		id: "scrum",
		answer: "We plan in short cycles",
		name: "Scrum",
		sprintsEnabled: true,
	},
	{
		id: "waterfall",
		answer: "We schedule phases",
		name: "Waterfall",
		sprintsEnabled: false,
	},
	{
		id: "hybrid",
		answer: "We combine phases and cycles",
		name: "Hybrid",
		sprintsEnabled: true,
	},
];
