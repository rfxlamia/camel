import {
	type CardAttachmentUploadResponse,
	cardAttachmentDownloadUrl,
	cardAttachmentOriginalUrl,
	cardAttachmentThumbnailUrl,
	createBoardApi,
} from "./boardApi";

// Load transport factories before UI re-exports, which can import the facade.
export { AssigneePicker } from "./AssigneePicker";
export { default as BoardCardTaxonomyFields } from "./BoardCardTaxonomyFields";
export {
	BoardProvider,
	type SaveCardResult,
	useBoard,
} from "./BoardContext";
export { BoardPageSurface } from "./BoardPageSurface";
export { BoardHeaderStats } from "./BoardToolbar";
export { moveCardToColumn, revertCardMove } from "./boardColumnMoves";
export type {
	Board,
	BoardEvent,
	BoardEventType,
	Card,
	CardAssignee,
	CardAttachment,
	Column,
	FlowMetrics,
	MetricsHistoryBucket,
} from "./boardTypes";
export { type BoardViewMode } from "./boardViewPrefs";
export { default as CardAttachments } from "./CardAttachments";
export { CardBody } from "./CardView";
export { default as ColumnView } from "./ColumnView";
export { default as ContextPanel } from "./ContextPanel";
export { ContextPanelSurface } from "./ContextPanelSurface";
export {
	describeCardEvent,
	findCardInColumns,
	getMissingCardRedirect,
	parseCardId,
} from "./cardPanel";
export { default as DashboardKpiCard } from "./DashboardKpiCard";
export { default as DashboardTrendCharts } from "./DashboardTrendCharts";
export { default as DashboardView } from "./DashboardView";
export {
	type ChartPoint,
	COLORS,
	countDelta,
	type Delta,
	durationDelta,
	toChartPoints,
} from "./dashboardMetrics";
export { describeEvent } from "./describeEvent";
export { default as ListView } from "./ListView";
export { SubtaskCardSections } from "./SubtaskCardSections";
export { default as TemplatePicker } from "./TemplatePicker";
export { default as TrashZone } from "./TrashZone";
export { backlogError, taskBacklog } from "./taskBacklog";
export {
	type TemplateColumn,
	WORKSPACE_TEMPLATES,
	type WorkspaceTemplate,
} from "./templates";
export { UnifiedBoardList } from "./UnifiedBoardList";
export { default as ViewSwitcher } from "./ViewSwitcher";
export {
	type CardAttachmentUploadResponse,
	cardAttachmentDownloadUrl,
	cardAttachmentOriginalUrl,
	cardAttachmentThumbnailUrl,
	createBoardApi,
};
