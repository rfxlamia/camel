/** 409 codes whose message says what the member can do (#475, #476, #478). */
const REFUSAL_CODES = new Set([
	"agent_board",
	"change_declined",
	"column_has_parent_tasks",
	"completed_ancestors",
	"conversion",
	"deletion",
	"deletion_choices",
	"epic_done",
	"epic_has_tasks",
	"epic_project_deleted",
	"no_done_column",
	"open_subtasks",
	"project_move",
	"required_column",
	"restore",
	"restore_task_first",
	"status_column_unmappable",
	"task_done",
	"task_has_subtasks",
	"tasks_busy",
	"wip_limit_reached",
]);

/**
 * The sentence for a refused change, else null. Check it before giving a 409
 * other words, such as the WIP limit's.
 */
export function refusalMessage(err: unknown): string | null {
	return err instanceof Error &&
		"code" in err &&
		REFUSAL_CODES.has(String(err.code))
		? err.message
		: null;
}
