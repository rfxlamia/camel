import { useSearchParams } from "react-router";

export type ProjectView = "board" | "list" | "timeline" | "planning";

function projectView(param: string | null): ProjectView {
	return param === "board" || param === "timeline" || param === "planning"
		? param
		: "list";
}

/** The project page's view, kept in the URL; List is the default. */
export function useProjectView() {
	const [searchParams, setSearchParams] = useSearchParams();
	const setView = (next: ProjectView) =>
		setSearchParams(
			(prev) => {
				const params = new URLSearchParams(prev);
				if (next === "list") params.delete("view");
				else params.set("view", next);
				return params;
			},
			{ replace: true },
		);
	return [projectView(searchParams.get("view")), setView] as const;
}
