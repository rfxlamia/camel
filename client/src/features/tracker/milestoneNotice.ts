import { type Driver, driver } from "driver.js";
import "driver.js/dist/driver.css";
import "./projectTour.css";

/**
 * Tells a project manager that milestones are gone and offers to convert them
 * into phases (#408). Loaded on demand (see TrackerMilestoneNotice). With no
 * `add-phase` control on the current view the popover is shown centred.
 * `onConvert` runs after the popover is gone; `onDismiss` when the person
 * closes it (close button, Esc), not when the caller destroys it.
 */
export function startMilestoneNotice(handlers: {
	onConvert: () => void;
	onDismiss: () => void;
}): Driver {
	const tour = driver({
		popoverClass: "project-tour",
		overlayColor: "var(--ui-scrim)",
		overlayOpacity: 0.4,
		overlayClickBehavior: "none",
		disableActiveInteraction: true,
		animate: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
		duration: 200,
		showProgress: false,
		showButtons: ["next", "close"],
		doneBtnText: "Convert to phases",
		closeBtnLabel: "Not now",
		onDestroyStarted: () => {
			handlers.onDismiss();
			tour.destroy();
		},
		steps: [
			{
				element: '[data-tour="add-phase"]',
				popover: {
					title: "Milestones are no longer used",
					description:
						"Milestone is no longer used, please convert it into a phase. Each one keeps its name and dates.",
					onNextClick: () => {
						tour.destroy();
						handlers.onConvert();
					},
				},
			},
		],
	});
	tour.drive();
	return tour;
}
