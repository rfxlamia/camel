import express, {
	type Express,
	type Request,
	type RequestHandler,
	type Response,
} from "express";
import type { Kysely, Transaction } from "kysely";
import { z } from "zod";
import type { DB } from "../../db/types.js";
import { logger } from "../../lib/logger.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { verifyGithubSignature } from "./webhook-signature.js";

export const GITHUB_WEBHOOK_PATH = "/api/github/webhook";

export type AfterCommitCallback = () => void | Promise<void>;

export type GithubWebhookContext = {
	deliveryId: string;
	event: string;
	/** Runs only after the delivery committed, e.g. realtime publishes. */
	afterCommit(fn: AfterCommitCallback): void;
};

/** Runs inside the delivery's transaction; a throw rolls the delivery back. */
export type GithubWebhookHandler = (
	trx: Transaction<DB>,
	payload: unknown,
	context: GithubWebhookContext,
) => Promise<void>;

export type GithubWebhookDeps = {
	db: Kysely<DB>;
	secret: string | undefined;
	handlers: Partial<Record<string, GithubWebhookHandler>>;
};

const deliveryHeader = z.string().trim().min(1, "Missing X-GitHub-Delivery");

function parseJson(raw: Buffer): { ok: true; value: unknown } | { ok: false } {
	try {
		return { ok: true, value: JSON.parse(raw.toString("utf8")) };
	} catch {
		return { ok: false };
	}
}

async function runAfterCommit(
	callbacks: AfterCommitCallback[],
	logContext: Record<string, string>,
) {
	for (const fn of callbacks) {
		try {
			await fn();
		} catch (err) {
			logger.error(
				{ err, ...logContext },
				"github webhook after-commit failed",
			);
		}
	}
}

export function createGithubWebhookHandler(
	deps: GithubWebhookDeps,
): RequestHandler {
	return async (req: Request, res: Response) => {
		if (!deps.secret) {
			return res.status(503).json({ error: "GitHub sync is not configured" });
		}
		const signature = req.get("x-hub-signature-256");
		if (
			!Buffer.isBuffer(req.body) ||
			!verifyGithubSignature(deps.secret, req.body, signature)
		) {
			return res.status(401).json({ error: "Invalid signature" });
		}
		const delivery = parseWith(deliveryHeader, req.get("x-github-delivery"));
		if (!delivery.ok) return sendValidationError(res, delivery.body);
		const payload = parseJson(req.body);
		if (!payload.ok) {
			return sendValidationError(res, { error: "Body must be JSON" });
		}
		const event = req.get("x-github-event") ?? "";
		const handler = deps.handlers[event];
		if (!handler) return res.json({ ignored: true });

		const callbacks: AfterCommitCallback[] = [];
		const context: GithubWebhookContext = {
			deliveryId: delivery.data,
			event,
			afterCommit: (fn) => {
				callbacks.push(fn);
			},
		};
		const logContext = { deliveryId: context.deliveryId, event };
		let duplicate: boolean;
		try {
			duplicate = await deps.db.transaction().execute(async (trx) => {
				const inserted = await trx
					.insertInto("github_webhook_deliveries")
					.values({ delivery_id: context.deliveryId, event })
					.onConflict((oc) => oc.column("delivery_id").doNothing())
					.returning("delivery_id")
					.executeTakeFirst();
				if (!inserted) return true;
				await handler(trx, payload.value, context);
				return false;
			});
		} catch (err) {
			// Answered here, not via next(err): the shared error handler maps some
			// messages to 4xx, and GitHub must see this as a server failure.
			logger.error({ err, ...logContext }, "github webhook handler failed");
			return res.status(500).json({ error: "Webhook processing failed" });
		}
		if (duplicate) return res.json({ duplicate: true });
		await runAfterCommit(callbacks, logContext);
		return res.json({ ok: true });
	};
}

/** Mount BEFORE express.json(): the signature is computed over the raw bytes. */
export function mountGithubWebhook(app: Express, deps: GithubWebhookDeps) {
	app.post(
		GITHUB_WEBHOOK_PATH,
		express.raw({ type: "application/json", limit: "1mb" }),
		createGithubWebhookHandler(deps),
	);
}
