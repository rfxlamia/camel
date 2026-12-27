import { Navigate, useLocation, useParams } from "react-router";
import { taskPath } from "../../shared/taskLink";

/** Tasks had their own page at /tracker/:key; old links open the drawer (#600). */
export default function LegacyTaskRedirect() {
	const { key = "" } = useParams();
	const { hash } = useLocation();
	return <Navigate to={taskPath(key, hash)} replace />;
}
