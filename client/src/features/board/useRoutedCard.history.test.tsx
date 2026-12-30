import { act, cleanup, render } from "@testing-library/react";
import { StrictMode, useSyncExternalStore } from "react";
import {
	createMemoryRouter,
	type InitialEntry,
	RouterProvider,
	useLocation,
	useNavigate,
	useParams,
} from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// The same function on every render, like the real one.
const showToast = vi.hoisted(() => vi.fn());
vi.mock("../../shared/ToastContext", () => ({
	useShowToast: () => showToast,
}));
vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);

import { ApiError } from "../../api";
import { apiMock, resetApiMock } from "../../shared/apiMock.test-support";
import { isOverPage, useOpenTask } from "../../shared/taskLink";
import type { Card } from "../../types";
import { parseCardId } from "./cardPanel";
import { useRoutedCard } from "./useRoutedCard";

const TASK = "/board?task=CAM-9";
const OVER_CARD = "/board/card/1?task=CAM-9";

/** What the Board has loaded; a delete reaches every mounted panel. */
const board = {
	card: null as Card | null,
	listeners: new Set<() => void>(),
	set(card: Card | null) {
		board.card = card;
		for (const listener of board.listeners) listener();
	},
	subscribe(listener: () => void) {
		board.listeners.add(listener);
		return () => board.listeners.delete(listener);
	},
};
let openTask: (href: string) => void;
let closeDrawer: () => void;
let selfDelete: () => void;

function Layout() {
	openTask = useOpenTask();
	const navigate = useNavigate();
	const { state } = useLocation();
	// Like TaskDrawer.
	closeDrawer = () => {
		if (!isOverPage(state)) throw new Error("no page under the drawer");
		void navigate(-1);
	};
	return null;
}
function Panel() {
	const cardId = parseCardId(useParams().cardId);
	const card = useSyncExternalStore(board.subscribe, () => board.card);
	const { onSelfDelete } = useRoutedCard({
		workspaceId: 7,
		cardId,
		found: card?.id === cardId ? card : null,
		boardLoaded: true,
	});
	selfDelete = onSelfDelete;
	return <Layout />;
}

function start(...entries: InitialEntry[]) {
	const router = createMemoryRouter(
		[
			{ path: "/board/card/:cardId", element: <Panel /> },
			{ path: "*", element: <Layout /> },
		],
		{ initialEntries: entries },
	);
	render(
		<StrictMode>
			<RouterProvider router={router} />
		</StrictMode>,
	);
	const go = async (delta: number) => {
		await act(async () => router.navigate(delta));
		return at();
	};
	const at = () => {
		const { pathname, search } = router.state.location;
		return pathname + search;
	};
	return { at, back: () => go(-1), forward: () => go(1) };
}
const open = (href: string) => act(async () => openTask(href));
const close = () => act(async () => closeDrawer());
const deleteCard = () => act(async () => board.set(null));

/** /team, then the Board, then its card. */
async function openCard() {
	const router = start("/team", "/board");
	await open("/board/card/1");
	expect(router.at()).toBe("/board/card/1");
	return router;
}

beforeEach(() => {
	board.card = { id: 1, key: "CAM-1", parent: null } as Card;
	apiMock.getCard.mockRejectedValue(new ApiError("Not found", 404));
});
afterEach(() => {
	cleanup();
	resetApiMock();
});

it.each([
	"its close button",
	"Back",
])("leaves the Board by one Back after a card is deleted under a drawer closed with %s (#630)", async (how) => {
	const router = await openCard();
	await open(TASK);
	expect(router.at()).toBe(OVER_CARD);
	await deleteCard();
	expect(router.at()).toBe(TASK);
	if (how === "Back") await router.back();
	else await close();
	expect(router.at()).toBe("/board");
	expect(await router.back()).toBe("/team");
});

it("keeps the drawer's task ahead, and never the deleted card (#630)", async () => {
	const router = await openCard();
	await open(TASK);
	await deleteCard();
	await close();
	expect(await router.forward()).toBe("/board");
	expect(await router.forward()).toBe(TASK);
});

it("finds the way back after a reload of the drawer (#630)", async () => {
	const state = { taskOverPage: true };
	board.card = null;
	const router = start(
		"/team",
		"/board",
		{ pathname: "/board/card/1", state },
		{ pathname: "/board", search: "?task=CAM-9", state },
	);
	await close();
	expect(router.at()).toBe("/board");
	expect(await router.back()).toBe("/team");
});

it("retraces every step when nothing is deleted (#630)", async () => {
	const router = await openCard();
	await open(TASK);
	await close();
	expect(router.at()).toBe("/board/card/1");
	expect(await router.back()).toBe("/board");
	expect(await router.back()).toBe("/team");
	expect(await router.forward()).toBe("/board");
	expect(await router.forward()).toBe("/board/card/1");
	expect(await router.forward()).toBe(OVER_CARD);
});

it.each([
	["someone else", () => {}],
	["the member", () => selfDelete()],
])("leaves the Board by one Back after %s deletes the open card (#630)", async (_who, before) => {
	const router = await openCard();
	before();
	await deleteCard();
	expect(router.at()).toBe("/board");
	expect(await router.back()).toBe("/team");
});

it("never steps past the Board from a card opened elsewhere (#630)", async () => {
	const router = start("/inbox", "/team");
	await open("/board/card/1");
	await open(TASK);
	await deleteCard();
	await close();
	expect(router.at()).toBe("/board");
	expect(await router.back()).toBe("/team");
});

it("does not reopen a drawer that a card replaced (#630)", async () => {
	const router = start("/team", TASK);
	await open("/board/card/1");
	await deleteCard();
	expect(router.at()).toBe("/board");
	expect(await router.back()).toBe(TASK);
});

it("never steps past the Board from an invalid card id (#630)", async () => {
	const router = start("/team", "/board");
	await open("/board/card/abc");
	expect(router.at()).toBe("/board");
	expect(await router.back()).toBe("/team");
});

it("closes both when a double click opened the card twice (#630)", async () => {
	const router = start("/team", "/board");
	await act(async () => {
		openTask("/board/card/1");
		openTask("/board/card/1");
	});
	await deleteCard();
	expect(router.at()).toBe("/board");
});
