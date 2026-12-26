import { api } from "../api";

const sending = new Map<string, ReturnType<typeof api.trashWorkItem>>();

/**
 * Moves a Task, Subtask or Epic to Trash (#557); it asks what it needs to. A
 * second press while one is on its way joins it and asks nothing again.
 */
export function trashWorkItem(
	workspaceId: number,
	key: string,
	version: number,
) {
	const id = `${workspaceId}/${key}`;
	let pending = sending.get(id);
	if (!pending) {
		pending = api
			.trashWorkItem(workspaceId, key, { version })
			.finally(() => sending.delete(id));
		sending.set(id, pending);
	}
	return pending;
}
