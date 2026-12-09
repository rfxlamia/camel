import { ClipboardList, RotateCcw } from "lucide-react";
import {
	buttonPrimaryClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import { staleAttributes, staleClass } from "./myWorkStale";
import type { MyWorkViewState } from "./myWorkUtils";
import type { LoadError } from "./useMyWorkData";

export function LoadingState() {
	return (
		<div
			data-testid="my-work-loading"
			role="status"
			aria-live="polite"
			aria-atomic="true"
			aria-label="Loading your work"
		>
			{[0, 1, 2, 3, 4].map((index) => (
				<div
					key={index}
					className="flex items-center gap-3 border-neutral-200 border-b px-4 py-4 last:border-b-0"
				>
					<div className="h-8 w-8 animate-pulse rounded-md bg-neutral-200 motion-reduce:animate-none" />
					<div className="min-w-0 flex-1 space-y-2">
						<div className="h-3 w-1/4 animate-pulse rounded bg-neutral-200 motion-reduce:animate-none" />
						<div className="h-3 w-2/3 animate-pulse rounded bg-neutral-100 motion-reduce:animate-none" />
					</div>
				</div>
			))}
		</div>
	);
}

export function TransientErrorState({
	error,
	onRetry,
}: {
	error: LoadError;
	onRetry: () => void;
}) {
	return (
		<div
			data-testid="my-work-error"
			role="alert"
			className="mx-auto flex max-w-xl flex-col items-center px-4 py-16 text-center"
		>
			<RotateCcw size={22} className="text-neutral-400" aria-hidden />
			<h2 className="mt-3 font-semibold text-neutral-900 text-base">
				Couldn't load your work
			</h2>
			<p className="mt-1 max-w-sm text-neutral-600 text-sm">
				{error.message === ""
					? "Check your connection and try again."
					: error.message}
			</p>
			<button
				type="button"
				onClick={onRetry}
				className={`mt-4 ${buttonSecondaryClass}`}
			>
				Try again
			</button>
		</div>
	);
}

export function EmptyResult({
	scope,
	query,
	stale = false,
	onShowAll,
}: {
	scope: MyWorkViewState["scope"];
	query: string;
	/** Previous scope's empty state, kept visible (faded, inert) during a switch. */
	stale?: boolean;
	onShowAll: () => void;
}) {
	return query ? (
		<SearchEmptyResult
			scope={scope}
			query={query}
			stale={stale}
			onShowAll={onShowAll}
		/>
	) : (
		<ScopeEmptyResult scope={scope} stale={stale} onShowAll={onShowAll} />
	);
}

function SearchEmptyResult({
	scope,
	query,
	stale,
	onShowAll,
}: {
	scope: MyWorkViewState["scope"];
	query: string;
	stale: boolean;
	onShowAll: () => void;
}) {
	return (
		<div
			className={`mx-auto flex max-w-xl flex-col items-center px-4 py-16 text-center ${staleClass(stale)}`}
			{...staleAttributes(stale)}
		>
			<ClipboardList size={22} className="text-neutral-400" aria-hidden />
			<h2 className="mt-3 font-semibold text-neutral-900 text-base">
				No work matches “{query}”
			</h2>
			<p className="mt-1 max-w-sm text-neutral-600 text-sm">
				Try a different search or clear the filters.
			</p>
			{scope === "active" && (
				<button
					type="button"
					onClick={onShowAll}
					className={`mt-4 ${buttonSecondaryClass}`}
				>
					Search all work
				</button>
			)}
		</div>
	);
}

function ScopeEmptyResult({
	scope,
	stale,
	onShowAll,
}: {
	scope: MyWorkViewState["scope"];
	stale: boolean;
	onShowAll: () => void;
}) {
	return (
		<div
			data-testid={
				scope === "active" ? "my-work-empty-active" : "my-work-empty-all"
			}
			className={`mx-auto flex max-w-xl flex-col items-center px-4 py-16 text-center ${staleClass(stale)}`}
			{...staleAttributes(stale)}
		>
			<ClipboardList size={22} className="text-neutral-400" aria-hidden />
			<h2 className="mt-3 font-semibold text-neutral-900 text-base">
				{scope === "active"
					? "Nothing active right now"
					: "No assigned work yet"}
			</h2>
			<p className="mt-1 max-w-sm text-neutral-600 text-sm">
				{scope === "active"
					? "Completed and canceled work is still available in your full history."
					: "Assigned Board cards and Tracker items will appear here."}
			</p>
			{scope === "active" && (
				<button
					type="button"
					onClick={onShowAll}
					className={`mt-4 ${buttonPrimaryClass}`}
				>
					View all work
				</button>
			)}
		</div>
	);
}
