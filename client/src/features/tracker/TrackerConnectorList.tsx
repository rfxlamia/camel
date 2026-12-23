import type { TrackerConnector } from "./trackerConnectors";
import { conflictText, lowerFirst } from "./trackerDependencyConflicts";

/** The drawn connectors in words, for screen readers. */
export function TrackerConnectorList({
	connectors,
}: {
	connectors: TrackerConnector[];
}) {
	const visible = connectors.filter((connector) => connector.visible);
	if (visible.length === 0) return null;
	return (
		<ul aria-label="Task links" className="sr-only">
			{visible.map(({ id, predecessor, successor, conflict }) => (
				<li key={id}>
					{conflict
						? `Dates conflict: ${successor.key} ${successor.title} ${lowerFirst(conflictText([predecessor]))}`
						: `${predecessor.key} ${predecessor.title} finishes before ${successor.key} ${successor.title} starts`}
				</li>
			))}
		</ul>
	);
}
