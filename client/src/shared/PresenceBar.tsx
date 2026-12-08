import type { PresenceUser, User } from "../types";
import { UserAvatar } from "./UserAvatar";

interface Props {
	users: PresenceUser[];
	self: User;
}

export default function PresenceBar({ users, self }: Props) {
	if (users.length === 0) return null;
	return (
		<div
			className="flex items-center gap-2"
			aria-label={`${users.length} online`}
		>
			<div className="flex -space-x-1.5">
				{users.slice(0, 6).map((u) => (
					<UserAvatar
						key={u.id}
						userId={u.id}
						name={u.displayName}
						size={28}
						title={u.id === self.id ? `${u.displayName} (you)` : u.displayName}
						className="border-2 border-white"
					>
						<span
							aria-hidden
							className="absolute -right-0.5 -bottom-0.5 h-2 w-2 rounded-full border border-white bg-success-500"
						/>
					</UserAvatar>
				))}
			</div>
			<span className="text-xs text-neutral-600">
				{users.length === 1 ? "Just you" : `${users.length} online`}
			</span>
		</div>
	);
}
