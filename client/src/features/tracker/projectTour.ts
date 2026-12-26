import { type Driver, driver } from "driver.js";
import "driver.js/dist/driver.css";
import "./projectTour.css";

/**
 * Shows the tour of a project page. Loaded on demand (see TrackerProjectTour).
 * A step whose target is not on the current view is shown centred, so its text
 * says where to look. `onEnd` also runs when the caller destroys the tour.
 * `canManage` says whether the viewer may add phases.
 */
export function startProjectTour(
	onEnd: () => void,
	canManage: boolean,
): Driver {
	const tour = driver({
		popoverClass: "project-tour",
		overlayColor: "var(--ui-scrim)",
		overlayOpacity: 0.4,
		overlayClickBehavior: "none",
		// Also keeps the target's controls out of the Tab order of the tour.
		disableActiveInteraction: true,
		animate: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
		// Arrow keys do nothing while a step moves, so keep that short.
		duration: 200,
		showProgress: true,
		progressText: "Step {{current}} of {{total}}",
		prevBtnText: "Back",
		nextBtnText: "Next",
		doneBtnText: "Done",
		closeBtnLabel: "Close tour",
		onDestroyed: onEnd,
		steps: [
			{
				element: '[data-tour="views"]',
				popover: {
					title: "Four views of one project",
					description:
						"Use the Board to move work, the List to group it by phase, the Timeline to see the dates and Planning to plan tasks and filter them by Epic.",
				},
			},
			{
				element: '[data-tour="add-phase"]',
				popover: {
					title: "Phases",
					description: `${
						canManage ? "Add" : "Owners, Admins and this project's managers add"
					} phases in the List, or on the Timeline for a key date as a one-day phase, when the work needs a schedule.`,
				},
			},
			{
				element: '[data-tour="settings"]',
				popover: {
					title: "Project settings",
					description:
						"See the planning settings and the project's managers. You can take this tour again from there.",
				},
			},
		],
	});
	tour.drive();
	return tour;
}
