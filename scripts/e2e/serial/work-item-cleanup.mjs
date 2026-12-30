export function workItemDeletePath({ id, key, columnId }) {
	return columnId != null
		? `/cards/${id}`
		: `/work-items/${encodeURIComponent(key)}`;
}
