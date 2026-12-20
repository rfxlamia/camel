import { Router } from "express";
import { trackerItemsRouter } from "../modules/tracker/index.js";

declare global {
	// biome-ignore lint/style/noNamespace: Express augmentation
	namespace Express {
		interface Request {
			canonicalWorkItemsRoute?: boolean;
			legacyTrackerPath?: boolean;
		}
	}
}

/**
 * Canonical `/work-items` routes alias the legacy `/tracker/items` handlers.
 * Rewrites the URL before dispatch so handler logic is not duplicated.
 */
export const workItemsRouter = Router({ mergeParams: true });

workItemsRouter.use((req, _res, next) => {
	req.legacyTrackerPath =
		req.path === "/tracker/items" || req.path.startsWith("/tracker/items/");
	req.canonicalWorkItemsRoute = true;
	req.url = req.url.replace(/^\/work-items/, "/tracker/items");
	next();
});

workItemsRouter.use(trackerItemsRouter);
