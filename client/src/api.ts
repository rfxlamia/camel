import { createActivityApi } from "./features/activity/api";
import { createAgentApi } from "./features/agent/api";
import { createAuthApi } from "./features/auth/api";
import { createBoardApi } from "./features/board/api";
import { createChatApi } from "./features/chat/api";
import { createChecklistApi } from "./features/checklist/api";
import { createCommentsApi } from "./features/comments/api";
import { createFocusApi } from "./features/focus/api";
import { createMessagesApi } from "./features/messages/api";
import { createMyWorkApi } from "./features/my-work/api";
import { createNotificationsApi } from "./features/notifications/api";
import { createSettingsApi } from "./features/settings/api";
import {
	createProjectActivityApi,
	createProjectLifecycleApi,
	createTrackerApi,
	createTrackerBaselineApi,
	createTrackerEpicApi,
	createTrackerEstimateApi,
	createTrackerSprintApi,
	createTrackerWorkflowApi,
	createWorkItemApi,
} from "./features/tracker/api";
import { createWorkspacesApi } from "./features/workspaces/api";
import { createApiRequest } from "./shared/apiRequest";

export {
	type TicketHistoryEntry,
	type TicketIntakeChatResponse,
	type TicketIntakeDraft,
} from "./features/agent/api";
export {
	type CardAttachmentUploadResponse,
	cardAttachmentDownloadUrl,
	cardAttachmentOriginalUrl,
	cardAttachmentThumbnailUrl,
} from "./features/board/api";
export {
	ApiError,
	configureRequestBoundaryForTests,
	resetRequestBoundaryForTests,
} from "./shared/apiRequest";

const request = createApiRequest();

export const api = {
	...createMyWorkApi(request),
	...createBoardApi(request),
	...createAuthApi(request),
	...createActivityApi(request),
	...createCommentsApi(request),
	...createChecklistApi(request),
	...createNotificationsApi(request),
	...createMessagesApi(request),
	...createSettingsApi(request),
	...createWorkspacesApi(request),
	...createWorkItemApi(request),
	...createProjectActivityApi(request),
	...createTrackerApi(request),
	...createProjectLifecycleApi(request),
	...createTrackerWorkflowApi(request),
	...createTrackerBaselineApi(request),
	...createTrackerEpicApi(request),
	...createTrackerEstimateApi(request),
	...createTrackerSprintApi(request),
	...createAgentApi(request),
	...createChatApi(request),
	...createFocusApi(request),
};
