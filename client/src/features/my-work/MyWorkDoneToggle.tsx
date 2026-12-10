import { Check, LoaderCircle } from "lucide-react";
import { MY_WORK_GROUP_STYLE } from "./myWorkGroupStyle";
import type { MyWorkStatusGroup } from "./myWorkStatus";
import type { MyWorkDoneActionController } from "./useMyWorkDoneAction";

/**
 * Fixed-width slot for the leading status circle. The strip under the row
 * renders an empty one too, so its text lines up with the title.
 */
export const TOGGLE_SLOT =
	"flex w-8 shrink-0 justify-center any-pointer-coarse:w-11";

// The button is the hit target (32px, 44px on coarse pointers); the visible
// circle inside it stays 20px so the row reads compact.
const TOGGLE_BUTTON =
	"group/toggle flex h-8 w-8 items-center justify-center rounded-full transition-transform any-pointer-coarse:h-11 any-pointer-coarse:w-11 motion-safe:active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary-600 motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-60";

/** Filled mint circle; the check draws in once when `celebrating`. */
function DoneMark({ celebrating }: { celebrating: boolean }) {
	return (
		<span className="flex h-5 w-5 items-center justify-center rounded-full bg-cat-mint-200 text-cat-mint-700">
			<svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden>
				<path
					data-testid="my-work-done-check"
					d="M5 12.5 10 17.5 19 7"
					stroke="currentColor"
					strokeWidth="3"
					strokeLinecap="round"
					strokeLinejoin="round"
					strokeDasharray="24"
					className={
						celebrating
							? "animate-check-draw motion-reduce:animate-check-fade"
							: undefined
					}
				/>
			</svg>
		</span>
	);
}

/**
 * Leading status circle that is the row's Mark done action. Done (locally or
 * per the shared snapshot) shows the filled check; items already terminal on
 * load show their static group mark; otherwise it is the button.
 */
export function MyWorkDoneToggle({
	controller,
	group,
	celebrating = false,
}: {
	controller: MyWorkDoneActionController;
	group: MyWorkStatusGroup;
	celebrating?: boolean;
}) {
	const style = MY_WORK_GROUP_STYLE[group];
	if (controller.completed) {
		return (
			<span className={TOGGLE_SLOT}>
				<DoneMark celebrating={celebrating} />
			</span>
		);
	}
	if (controller.hideButton) {
		const Icon = style.icon;
		return (
			<span className={TOGGLE_SLOT}>
				<Icon
					data-testid="my-work-status-static"
					size={20}
					className={style.iconTone}
					aria-hidden
				/>
			</span>
		);
	}
	const { identity, reasonId, handleClick, inFlight, disabledReason } =
		controller;
	return (
		<span className={TOGGLE_SLOT}>
			<button
				type="button"
				onClick={handleClick}
				disabled={disabledReason !== null}
				aria-label="Mark done"
				aria-describedby={reasonId}
				aria-busy={inFlight || undefined}
				title={disabledReason ?? undefined}
				data-testid={`my-work-done-action-${identity.replace(/[^a-zA-Z0-9_-]+/g, "-")}`}
				className={`${TOGGLE_BUTTON} ${style.iconTone}`}
			>
				<span
					data-testid="my-work-done-circle"
					className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-current bg-white transition-colors group-hover/toggle:bg-neutral-50 motion-reduce:transition-none"
				>
					{inFlight ? (
						<LoaderCircle
							size={12}
							className="animate-spin motion-reduce:animate-none"
							aria-hidden
						/>
					) : (
						<Check
							size={11}
							strokeWidth={3}
							className="opacity-0 transition-opacity group-hover/toggle:opacity-40 motion-reduce:transition-none"
							aria-hidden
						/>
					)}
				</span>
			</button>
		</span>
	);
}
