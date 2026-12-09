import type { MyWorkItem, MyWorkWorkspace } from "../../shared/myWorkTypes";
import { useWorkspace } from "../../shared/WorkspaceContext";
import type { WorkItemSource } from "../../types";
import MyWorkDetailSheet from "./MyWorkDetailSheet";
import MyWorkHeader from "./MyWorkHeader";
import MyWorkList from "./MyWorkList";
import MyWorkNewTaskDialog from "./MyWorkNewTaskDialog";
import { SessionErrorState } from "./MyWorkSessionError";
import { EmptyResult, LoadingState, TransientErrorState } from "./MyWorkStates";
import MyWorkSummary from "./MyWorkSummary";
import MyWorkToolbar from "./MyWorkToolbar";
import type { MyWorkDetailSelection } from "./myWorkNavigation";
import type { MyWorkViewState } from "./myWorkUtils";
import { useDelayedLoading } from "./useDelayedLoading";
import type { LoadError, LoadedPage } from "./useMyWorkData";
import { useMyWorkNewTaskEntry } from "./useMyWorkNewTaskEntry";

type MyWorkViewUpdate = (
	patch: Partial<MyWorkViewState>,
	options?: { resetPage?: boolean },
) => void;

export interface MyWorkPageViewProps {
	view: MyWorkViewState;
	detailSelection: MyWorkDetailSelection | null;
	loaded: LoadedPage | null;
	/** Full Active candidate set for the summary; null outside the Active scope. */
	activeItems?: MyWorkItem[] | null;
	loading: boolean;
	loadError: LoadError | null;
	workspaceOptions: MyWorkWorkspace[];
	updateView: MyWorkViewUpdate;
	handlePageChange: (page: number) => void;
	onRefresh: () => void;
	onListRefresh: () => void;
	onRetry: () => void;
	onSelect: (item: MyWorkItem) => void;
	onCloseDetail: () => void;
	detailRefreshToken: number;
}

export function MyWorkPageView(props: MyWorkPageViewProps) {
	const {
		view,
		loaded,
		activeItems,
		loading,
		loadError,
		workspaceOptions,
		updateView,
		handlePageChange,
		onRefresh,
		onListRefresh,
		onRetry,
		onSelect,
	} = props;
	const { workspaces = [] } = useWorkspace();
	const entry = useMyWorkNewTaskEntry(onListRefresh);
	return (
		<div className="min-h-full">
			<div className="mx-auto max-w-6xl px-4 pt-5 pb-8 md:px-6 md:pt-7">
				<MyWorkHeader
					loading={loading}
					onRefresh={onRefresh}
					onNewTask={entry.openDialog}
					newTaskDisabled={workspaces.length === 0}
				/>
				{activeItems && <MyWorkSummary items={activeItems} />}
				<div className="mt-4 flex flex-col gap-4">
					<MyWorkToolbar
						scope={view.scope}
						q={view.q}
						workspaceId={view.workspaceId}
						source={view.source}
						workspaces={workspaceOptions}
						activeCount={view.scope === "active" ? loaded?.total : undefined}
						onScopeChange={(scope) => updateView({ scope })}
						onQueryChange={(q) => updateView({ q })}
						onWorkspaceChange={(workspaceId) => updateView({ workspaceId })}
						onSourceChange={(source: WorkItemSource | "") =>
							updateView({ source })
						}
					/>
					<MyWorkContent
						loaded={loaded}
						loading={loading}
						loadError={loadError}
						scope={view.scope}
						query={view.q}
						onRetry={onRetry}
						onListRefresh={onListRefresh}
						onShowAll={() => updateView({ scope: "all" })}
						onPageChange={handlePageChange}
						onSelect={onSelect}
					/>
				</div>
			</div>
			<MyWorkDetail {...props} />
			<MyWorkNewTaskDialog
				open={entry.open}
				onClose={entry.closeDialog}
				onCreated={entry.handleCreated}
				onOpen={entry.handleOpen}
				view={view}
			/>
		</div>
	);
}

type MyWorkDetailProps = Pick<
	MyWorkPageViewProps,
	"detailSelection" | "onCloseDetail" | "onListRefresh" | "detailRefreshToken"
>;

function MyWorkDetail({
	detailSelection,
	onCloseDetail,
	onListRefresh,
	detailRefreshToken,
}: MyWorkDetailProps) {
	if (!detailSelection) return null;
	return (
		<MyWorkDetailSheet
			selection={detailSelection}
			onClose={onCloseDetail}
			onRefresh={onListRefresh}
			refreshToken={detailRefreshToken}
		/>
	);
}

interface MyWorkContentProps {
	loaded: LoadedPage | null;
	loading: boolean;
	loadError: LoadError | null;
	scope: MyWorkViewState["scope"];
	query: string;
	onRetry: () => void;
	onListRefresh: () => void;
	onShowAll: () => void;
	onPageChange: (page: number) => void;
	onSelect: (item: MyWorkItem) => void;
}

function MyWorkContent({
	loaded,
	loading,
	loadError,
	scope,
	query,
	onRetry,
	onListRefresh,
	onShowAll,
	onPageChange,
	onSelect,
}: MyWorkContentProps) {
	const showSkeleton = useDelayedLoading(loading);
	if (showSkeleton) return <LoadingState />;
	if (loadError) {
		return loadError.kind === "auth" ? (
			<SessionErrorState />
		) : (
			<TransientErrorState error={loadError} onRetry={onRetry} />
		);
	}
	if (loaded?.items.length === 0) {
		return <EmptyResult scope={scope} query={query} onShowAll={onShowAll} />;
	}
	if (!loaded) return null;
	return (
		<>
			{loaded.candidateSetIncomplete && (
				<p
					role="status"
					className="rounded-lg bg-neutral-100 px-4 py-2 text-neutral-600 text-xs"
				>
					Showing the first {loaded.total} active matches. Narrow filters or
					search to find more.
				</p>
			)}
			<MyWorkList
				items={loaded.items}
				scope={scope}
				page={loaded.page}
				pageCount={loaded.pageCount}
				hasPrevious={loaded.hasPrevious}
				hasNext={loaded.hasNext}
				onPageChange={onPageChange}
				onSelect={onSelect}
				onRefresh={onListRefresh}
			/>
		</>
	);
}
