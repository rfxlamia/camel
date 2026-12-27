import {
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { api } from "../../api";
import { TrackerDependencyGroup } from "./TrackerDependencyGroup";
import { findConflicts, linkConflictText } from "./trackerDependencyConflicts";
import type { TrackerDependency, WorkItem } from "./trackerTypes";
import {
	type SubscribeLiveEvents,
	useLiveItemSubscription,
} from "./useLiveItemSubscription";
import { useProjectDependencies } from "./useProjectDependencies";
import { useTrackerProjectItems } from "./useTrackerProjectItems";

interface Props {
	workspaceId: number;
	item: WorkItem;
	subscribeTrackerEvents?: SubscribeLiveEvents;
	subscribeCardEvents?: SubscribeLiveEvents;
	onOpenItem: (key: string) => void;
	/** Called after a link was added or removed here. */
	onChanged: () => void;
}

type Side = "blockedBy" | "blocks";

const BUSY = "Still saving the last change. Try again in a moment.";

/** The tasks this one waits for, and the tasks that wait for it. */
export function TrackerDependencies({ item, ...props }: Props) {
	// Another key, so that no open picker outlives an archive.
	if (item.projectId == null)
		return (
			<Section>
				<p className="text-muted text-sm">
					Add this task to a project to link it to other tasks.
				</p>
			</Section>
		);
	return (
		<ProjectDependencies
			key={`${item.projectId}:${item.projectArchived === true}`}
			{...props}
			item={item}
			projectId={item.projectId}
		/>
	);
}

function Section({
	children,
	count,
	alert,
}: {
	children: ReactNode;
	count?: number;
	alert?: string | null;
}) {
	return (
		<section className="mt-6 border-t border-line pt-4">
			{alert && (
				<p role="alert" className="mb-3 text-error-900 text-sm">
					{alert}
				</p>
			)}
			<details>
				<summary className="mb-3 cursor-pointer py-1 font-semibold text-xs text-muted uppercase tracking-[0.08em] hover:text-content">
					{count === undefined ? "Linked tasks" : `Linked tasks (${count})`}
				</summary>
				{children}
			</details>
		</section>
	);
}

/** The workspace's tasks, kept live; each full load also reloads the links. */
function useLinkableItems({
	workspaceId,
	subscribeTrackerEvents,
	subscribeCardEvents,
	archivedProjectId,
}: Pick<
	Props,
	"workspaceId" | "subscribeTrackerEvents" | "subscribeCardEvents"
> & {
	/** The workspace's list leaves the tasks of an archived project out. */
	archivedProjectId?: number;
}) {
	const list = useTrackerProjectItems();
	const { items, itemsRef, updateItems, deletedKeysRef, hasPending } = list;
	const { beginItemsLoad } = list;
	const [loads, setLoads] = useState(0);
	const [loaded, setLoaded] = useState(false);
	const [error, setError] = useState(false);

	const loadData = useCallback(async () => {
		setLoads((n) => n + 1);
		const install = beginItemsLoad();
		try {
			install(
				await (archivedProjectId === undefined
					? api.listWorkItems(workspaceId)
					: api.listWorkItems(workspaceId, { projectId: archivedProjectId })),
			);
			setLoaded(true);
			setError(false);
			return true;
		} catch {
			setError(true);
			return false;
		}
	}, [workspaceId, beginItemsLoad, archivedProjectId]);
	useEffect(() => {
		void loadData();
	}, [loadData]);
	useLiveItemSubscription({
		workspaceId,
		subscribeTrackerEvents,
		subscribeCardEvents,
		itemsRef,
		updateItems,
		deletedKeysRef,
		hasPending,
		loadData,
	});
	return { items, loads, loaded, error };
}

function ProjectDependencies({
	item,
	projectId,
	onOpenItem,
	onChanged,
	...source
}: Props & { projectId: number }) {
	const readOnly = item.projectArchived === true;
	const tasks = useLinkableItems({
		...source,
		archivedProjectId: readOnly ? projectId : undefined,
	});
	const deps = useProjectDependencies(
		source.workspaceId,
		projectId,
		tasks.loads,
	);
	const [openPicker, setOpenPicker] = useState<Side | null>(null);
	const [message, setMessage] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const savingRef = useRef(false);

	const { items } = tasks;
	const { links } = deps;
	const sides = useMemo(() => {
		const linked = (ids: number[]) =>
			items.filter((task) => ids.includes(task.id));
		return {
			blockedBy: linked(
				links
					.filter((l) => l.successorId === item.id)
					.map((l) => l.predecessorId),
			),
			blocks: linked(
				links
					.filter((l) => l.predecessorId === item.id)
					.map((l) => l.successorId),
			),
		};
	}, [items, links, item.id]);

	// The page's item can be behind a live change, and the list behind a save.
	const conflicts = useMemo(() => {
		const known = new Map(items.map((task) => [task.id, task]));
		const listed = known.get(item.id);
		if (!listed || listed.version < item.version) known.set(item.id, item);
		return new Map(
			findConflicts(known.values(), links)
				.filter((c) => [c.predecessor.id, c.successor.id].includes(item.id))
				.map(({ predecessor, successor }) => [
					predecessor.id === item.id ? successor.id : predecessor.id,
					linkConflictText(predecessor, successor),
				]),
		);
	}, [items, links, item]);

	const linkTo = (side: Side, other: number): TrackerDependency =>
		side === "blockedBy"
			? { predecessorId: other, successorId: item.id }
			: { predecessorId: item.id, successorId: other };

	const change = async (send: () => Promise<void>) => {
		if (savingRef.current) {
			setMessage(BUSY);
			return;
		}
		savingRef.current = true;
		setSaving(true);
		setMessage(null);
		try {
			await send();
			onChanged();
		} catch (err) {
			setMessage((err as Error).message);
		} finally {
			savingRef.current = false;
			setSaving(false);
			setMessage((shown) => (shown === BUSY ? null : shown));
		}
	};

	const failed = tasks.error || deps.error;
	const ready = tasks.loaded && deps.loaded;
	const alert = failed
		? "Couldn't load linked tasks. Reload the page to try again."
		: message;

	const renderGroup = (side: Side, name: string, addLabel: string) => (
		<TrackerDependencyGroup
			name={name}
			addLabel={addLabel}
			tasks={sides[side]}
			conflicts={conflicts}
			candidates={items.filter(
				(task) =>
					task.projectId === projectId &&
					task.id !== item.id &&
					!sides[side].includes(task),
			)}
			saving={saving}
			readOnly={readOnly}
			pickerOpen={openPicker === side}
			onPickerOpenChange={(open) => setOpenPicker(open ? side : null)}
			onOpenItem={onOpenItem}
			onAdd={(id) => void change(() => deps.add(linkTo(side, id)))}
			onRemove={(id) => void change(() => deps.remove(linkTo(side, id)))}
		/>
	);

	return (
		<Section
			count={ready ? sides.blockedBy.length + sides.blocks.length : undefined}
			alert={alert}
		>
			{!ready && !failed && (
				<p className="text-muted text-sm">Loading linked tasks…</p>
			)}
			{ready && (
				<div className="space-y-5">
					{renderGroup(
						"blockedBy",
						"Blocked by",
						"Add task that blocks this one",
					)}
					{renderGroup("blocks", "Blocks", "Add task this one blocks")}
				</div>
			)}
		</Section>
	);
}
