import { createHmac, randomUUID } from "node:crypto";
import cookieParser from "cookie-parser";
import express from "express";
import { csrfProtection } from "../../middleware/csrf.js";
import { type GithubWebhookDeps, mountGithubWebhook } from "./index.js";

export const TEST_SECRET = "test-webhook-secret";

/** Same order as server/src/index.ts: webhook first, then JSON + CSRF. */
export function buildWebhookTestApp(deps: GithubWebhookDeps) {
	const app = express();
	mountGithubWebhook(app, deps);
	app.use(express.json());
	app.use(cookieParser());
	app.use(csrfProtection);
	return app;
}

export function signedHeaders(
	raw: string,
	event: string,
	deliveryId: string = randomUUID(),
	secret: string = TEST_SECRET,
) {
	return {
		"Content-Type": "application/json",
		"X-GitHub-Event": event,
		"X-GitHub-Delivery": deliveryId,
		"X-Hub-Signature-256": `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`,
	};
}
