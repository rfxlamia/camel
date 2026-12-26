// The error of every refused or failed API request.
import type { FocusSession } from "../types";
import type { TaskCreateFieldErrors } from "./taskCreateContracts";
import type {
	ColumnCandidate,
	CompletedAncestor,
	Conversion,
	Deletion,
	DeletionChoices,
	EpicMove,
	ProjectMove,
	RestorePreview,
} from "./workItemPrompts";

export class ApiError extends Error {
	session?: FocusSession | null;
	/** With `completed_ancestors`: the completed work the change would reopen. */
	ancestors?: CompletedAncestor[];
	/** With `project_move`: what the change does beyond itself. */
	move?: ProjectMove | EpicMove;
	/** With `column_choice`: the columns that have the status (#472). */
	columns?: ColumnCandidate[];
	/** With `conversion`: what converting would do (#556). */
	conversion?: Conversion;
	/** With `deletion` and `deletion_choices` (#557). */
	deletion?: Deletion;
	choices?: DeletionChoices;
	/** With `restore` (#557). */
	restore?: RestorePreview;

	constructor(
		message: string,
		public status: number,
		public code?: string,
		public retryAfterMs?: number,
		public fieldErrors?: TaskCreateFieldErrors,
		session?: FocusSession | null,
	) {
		super(message);
		this.session = session;
	}
}
