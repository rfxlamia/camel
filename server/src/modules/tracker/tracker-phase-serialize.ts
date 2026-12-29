export const PHASE_COLUMNS = [
	"id",
	"project_id",
	"name",
	"subtitle",
	"start_date",
	"end_date",
	"position",
	"version",
	"completed_on",
	"completion_reason",
	"created_at",
	"updated_at",
] as const;

export type PhaseRow = {
	id: number;
	project_id: number;
	name: string;
	subtitle: string;
	start_date: Date | string | null;
	end_date: Date | string | null;
	position: number;
	version: number;
	completed_on?: Date | string | null;
	completion_reason?: string | null;
	created_at: Date | string;
	updated_at: Date | string;
};

export function formatDate(value: Date | string | null): string | null {
	if (value == null) return null;
	if (typeof value === "string") return value.slice(0, 10);
	// node-postgres reads a DATE as local midnight, so read it back locally;
	// toISOString would move it a day back on a server ahead of UTC.
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

export function formatTimestamp(value: Date | string): string {
	if (value instanceof Date) return value.toISOString();
	return value;
}

export function serializePhase(row: PhaseRow) {
	return {
		id: row.id,
		projectId: row.project_id,
		name: row.name,
		subtitle: row.subtitle,
		startDate: formatDate(row.start_date),
		endDate: formatDate(row.end_date),
		position: row.position,
		version: row.version,
		completedOn: formatDate(row.completed_on ?? null),
		completionReason: row.completion_reason ?? null,
		createdAt: formatTimestamp(row.created_at),
		updatedAt: formatTimestamp(row.updated_at),
	};
}

/** 409 body for a name that another phase of the project has. */
export const phaseNameTaken = (name: string) => ({
	error: `This project already has a phase named "${name}".`,
	code: "name_taken",
});

/** Names are unique among a project's phases that are not deleted. */
export function isPhaseNameTaken(error: unknown): boolean {
	const { code, constraint } = (error ?? {}) as Record<string, unknown>;
	return code === "23505" && constraint === "idx_tracker_phases_project_name";
}

/** Runs a write of a phase's name; the database decides who has it. */
export async function uniquePhaseName<T>(write: () => Promise<T>) {
	try {
		return await write();
	} catch (error) {
		if (isPhaseNameTaken(error)) return "name_taken" as const;
		throw error;
	}
}
