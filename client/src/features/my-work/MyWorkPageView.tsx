import type {
	MyWorkItem,
	MyWorkLocation,
	MyWorkWorkspace,
} from "../../shared/myWorkTypes";
import { useWorkspace } from "../../shared/WorkspaceContext";
import MyWorkDetailSheet from "./MyWorkDetailSheet";
import MyWorkHeader from "./MyWorkHeader";
import MyWorkList from "./MyWorkList";
import MyWorkNewTaskDialog from "./MyWorkNewTaskDialog";
import { SessionErrorState } from "./MyWorkSessionError";
import { EmptyResult, LoadingState, TransientErrorState } from "./MyWorkStates";
import MyWorkSummaryCollapse from "./MyWorkSummaryCollapse";
import MyWorkToolbar from "./MyWorkToolbar";
import type { MyWorkDetailSelection } from "./myWorkNavigation";
import { staleAttributes } from "./myWorkStale";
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
	/** `loaded` is the previous scope's data, shown while the new scope loads. */
	stale?: boolean;
	loadedScope?: MyWorkViewState["scope"] | null;
	loadedQuery?: string | null;
	loading: boolean;
	loadError: LoadError | null;
	workspaceOptions: MyWorkWorkspace[];
	updateView: MyWorkViewUpdate;
	handlePageChange: (page: number) => void;
	/** Each refresh resolves once the reloaded list has landed. */
	onRefresh: () => void | Promise<void>;
	onListRefresh: () => void | Promise<void>;
	onRetry: () => void | Promise<void>;
	onSelect: (item: MyWorkItem) => void;
	onCloseDetail: () => void;
	detailRefreshToken: number;
}

export function MyWorkPageView(props: MyWorkPageViewProps) {
	const {
		view,
		loaded,
		activeItems,
		stale = false,
		loadedScope,
		loadedQuery,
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
	// One delayed flag drives every loading cue, so loads under 200ms show none.
	const showLoading = useDelayedLoading(loading);
	// Hold Active-derived chrome through a scope switch until the new data or
	// the loading surface arrives; `loadedScope` covers the render before the
	// hook marks the load stale.
	const holdActive =
		!loadError &&
		view.scope !== "active" &&
		loadedScope === "active" &&
		!showLoading;
	const activeCount =
		loadedScope === "active" &&
		!loadError &&
		(view.scope === "active" || !showLoading)
			? loaded?.total
			: undefined;
	return (
		<div className="min-h-full">
			<div className="mx-auto max-w-6xl px-4 pt-5 pb-8 md:px-6 md:pt-7">
				<MyWorkHeader
					loading={showLoading}
					onRefresh={onRefresh}
					onNewTask={entry.openDialog}
					newTaskDisabled={workspaces.length === 0}
				/>
				<MyWorkSummaryCollapse items={activeItems} hold={holdActive} />
				<div className="mt-4 flex flex-col gap-4">
					<MyWorkToolbar
						scope={view.scope}
						q={view.q}
						workspaceId={view.workspaceId}
						source={view.source}
						workspaces={workspaceOptions}
						activeCount={activeCount}
						onScopeChange={(scope) => updateView({ scope })}
						onQueryChange={(q) => updateView({ q })}
						onWorkspaceChange={(workspaceId) => updateView({ workspaceId })}
						onSourceChange={(source: MyWorkLocation | "") =>
							updateView({ source })
						}
					/>
					<MyWorkContent
						loaded={loaded}
						showSkeleton={showLoading}
						loadError={loadError}
						stale={stale}
						scope={loadedScope ?? view.scope}
						query={loadedQuery ?? view.q}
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
	showSkeleton: boolean;
	loadError: LoadError | null;
	stale: boolean;
	/** Scope/query of the data being shown, which lags the view during a switch. */
	scope: MyWorkViewState["scope"];
	query: string;
	onRetry: () => void | Promise<void>;
	onListRefresh: () => void | Promise<void>;
	onShowAll: () => void;
	onPageChange: (page: number) => void;
	onSelect: (item: MyWorkItem) => void;
}

function MyWorkContent({
	loaded,
	showSkeleton,
	loadError,
	stale,
	scope,
	query,
	onRetry,
	onListRefresh,
	onShowAll,
	onPageChange,
	onSelect,
}: MyWorkContentProps) {
	if (showSkeleton) return <LoadingState />;
	if (loadError) {
		return loadError.kind === "auth" ? (
			<SessionErrorState />
		) : (
			<TransientErrorState error={loadError} onRetry={onRetry} />
		);
	}
	if (loaded?.items.length === 0) {
		return (
			<EmptyResult
				scope={scope}
				query={query}
				stale={stale}
				onShowAll={onShowAll}
			/>
		);
	}
	if (!loaded) return null;
	return (
		<>
			{loaded.candidateSetIncomplete && (
				<p
					role="status"
					className={`rounded-lg bg-neutral-100 px-4 py-2 text-neutral-600 text-xs`}
					{...staleAttributes(stale)}
				>
					Showing the first {loaded.total} active matches. Narrow filters or
					search to find more.
				</p>
			)}
			<MyWorkList
				items={loaded.items}
				scope={scope}
				stale={stale}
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
