import { Timer } from "lucide-react";
import { useNavigate } from "react-router";
import { useFocusSession } from "../features/focus";

/** Icon-only header button that returns to the live focus session. */
export default function FocusIndicator() {
	const { session, loading } = useFocusSession();
	const navigate = useNavigate();

	if (loading || session === null) {
		return null;
	}

	return (
		<button
			type="button"
			onClick={() => navigate("/focus")}
			aria-label="Focus active"
			title="Focus active"
			className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-neutral-700 hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
		>
			<Timer size={18} aria-hidden />
		</button>
	);
}
