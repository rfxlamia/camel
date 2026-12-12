import { ArrowRight, Users } from "lucide-react";
import { Link } from "react-router";
import { buttonPrimaryClass } from "../../shared/atomClasses";
import EmptyState from "../../shared/EmptyState";

interface Props {
	/** "solo": one member; "idle": a team where nobody has open items. */
	kind: "solo" | "idle";
	/** Owner/admin may invite; others get a board link instead. */
	canInvite: boolean;
}

/** Calm empty states for the Workload section (#274 AC6); never a dead end. */
export function WorkloadEmpty({ kind, canInvite }: Props) {
	const invite = kind === "solo" && canInvite;
	const title =
		kind === "solo" ? "Workload needs a team" : "No open work assigned";
	const description =
		kind === "idle"
			? "Assign items on the board or in Tracker to see each person's load."
			: canInvite
				? "Invite teammates to see who has room and who is stretched."
				: "Ask a workspace admin to invite teammates, then you'll see who has room and who is stretched.";
	return (
		<EmptyState
			className="px-6 py-10"
			icon={Users}
			title={title}
			description={description}
			action={
				<Link
					to={invite ? "/settings#invite-member" : "/board"}
					className={buttonPrimaryClass}
				>
					{invite ? "Invite teammates" : "Go to board"}
					<ArrowRight size={14} aria-hidden />
				</Link>
			}
		/>
	);
}
