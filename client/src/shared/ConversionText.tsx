import { PreviewGroups } from "./PreviewGroups";
import type { Conversion } from "./workItemPrompts";

const NAMES = { task: "a Task", subtask: "a Subtask", epic: "an Epic" };

export const conversionTitle = ({ item }: Conversion) =>
	`Convert ${item.key} to ${NAMES[item.to]}?`;

/** What the server says a conversion does (#556). */
export function ConversionText({ conversion }: { conversion: Conversion }) {
	return (
		<>
			<p className="mt-3 break-words text-sm">{conversion.item.title}</p>
			<PreviewGroups label="What changes" groups={conversion.groups} />
		</>
	);
}
