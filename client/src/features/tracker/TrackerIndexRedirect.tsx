import { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useWorkspace } from "../../shared/WorkspaceContext";

export default function TrackerIndexRedirect() {
	const { activeWorkspaceId, setBoardViewMode } = useWorkspace();
	const [params] = useSearchParams();
	const projects = params.get("tab") === "projects";
	const navigate = useNavigate();
	useEffect(() => {
		if (projects) {
			void navigate("/projects", { replace: true });
		} else if (activeWorkspaceId !== null) {
			setBoardViewMode("list");
			void navigate("/board", { replace: true });
		}
	}, [activeWorkspaceId, navigate, projects, setBoardViewMode]);
	return null;
}
