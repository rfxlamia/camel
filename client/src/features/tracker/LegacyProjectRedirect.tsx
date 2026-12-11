import { Navigate, useLocation, useParams } from "react-router";

/**
 * Projects moved from /tracker/p/:id to /projects/:id. Old bookmarks, shared
 * links and notifications keep working; the query (e.g. ?view=timeline) and
 * hash carry over.
 */
export default function LegacyProjectRedirect() {
	const { projectId = "" } = useParams();
	const { search, hash } = useLocation();
	return (
		<Navigate
			to={`/projects/${encodeURIComponent(projectId)}${search}${hash}`}
			replace
		/>
	);
}
