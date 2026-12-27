import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const navigate = vi.hoisted(() => vi.fn());
const showToast = vi.hoisted(() => vi.fn());
const route = vi.hoisted(() => ({ search: "", state: null as object | null }));
vi.mock("react-router", () => ({
	useLocation: () => ({ pathname: "/board/card/1", hash: "", ...route }),
	useNavigate: () => navigate,
}));
vi.mock("../../shared/ToastContext", () => ({
	useShowToast: () => showToast,
}));
vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);

import { ApiError } from "../../api";
import { apiMock, resetApiMock } from "../../shared/apiMock.test-support";
import type { Card } from "../../types";
import { useRoutedCard } from "./useRoutedCard";

const task = { id: 1, key: "CAM-1", parent: null } as Card;
const subtask = {
	id: 2,
	key: "CAM-2",
	parent: { id: 1, key: "CAM-1", title: "Launch" },
} as Card;

type Props = Parameters<typeof useRoutedCard>[0];
const on = (cardId: number | null, found: Card | null): Props => ({
	workspaceId: 7,
	cardId,
	found,
	boardLoaded: true,
});
const show = (initialProps: Props) =>
	renderHook((props: Props) => useRoutedCard(props), { initialProps });
const flush = () => act(async () => {});

beforeEach(() => {
	apiMock.getCard.mockResolvedValue(subtask);
});
afterEach(() => {
	cleanup();
	resetApiMock();
	vi.clearAllMocks();
});

describe("useRoutedCard", () => {
	it("sends a Subtask the Board does not show to its drawer, once asked", async () => {
		const { rerender } = show(on(2, null));
		rerender(on(2, null));
		await flush();
		expect(apiMock.getCard).toHaveBeenCalledExactlyOnceWith(7, 2);
		expect(navigate).toHaveBeenCalledExactlyOnceWith("/board?task=CAM-2", {
			replace: true,
		});
		expect(showToast).not.toHaveBeenCalled();
	});

	it("does so from an open card too, without calling it deleted", async () => {
		const { rerender } = show(on(1, task));
		rerender(on(2, null));
		await flush();
		expect(navigate).toHaveBeenCalledExactlyOnceWith("/board?task=CAM-2", {
			replace: true,
		});
		expect(showToast).not.toHaveBeenCalled();
	});

	it.each([
		["is not a Subtask", () => apiMock.getCard.mockResolvedValue(task)],
		["is gone", () => apiMock.getCard.mockRejectedValue(new Error("404"))],
	])("closes when the card %s", async (_why, arrange) => {
		arrange();
		show(on(1, null));
		await flush();
		expect(navigate).toHaveBeenCalledExactlyOnceWith("/board", {
			replace: true,
		});
	});

	it("closes an invalid id without asking", async () => {
		show(on(null, null));
		expect(navigate).toHaveBeenCalledWith("/board", { replace: true });
		expect(apiMock.getCard).not.toHaveBeenCalled();
	});

	it("ignores a late answer once the Board has the card or the panel moved on", async () => {
		let answer: (card: Card) => void = () => {};
		apiMock.getCard.mockImplementation(
			() =>
				new Promise<Card>((resolve) => {
					answer = resolve;
				}),
		);
		const { rerender, result } = show(on(1, null));
		rerender(on(1, task));
		await act(async () => answer(task));
		expect(result.current.card).toBe(task);
		expect(navigate).not.toHaveBeenCalled();
	});

	it("sends a Task of an archived project to its drawer", async () => {
		apiMock.getCard.mockResolvedValue({ ...task, projectArchived: true });
		show(on(1, null));
		await flush();
		expect(navigate).toHaveBeenCalledExactlyOnceWith("/board?task=CAM-1", {
			replace: true,
		});
		expect(showToast).not.toHaveBeenCalled();
	});

	it("does so for a shown card, and says why", async () => {
		apiMock.getCard.mockResolvedValue({ ...task, projectArchived: true });
		const { rerender } = show(on(1, task));
		rerender(on(1, null));
		await flush();
		expect(navigate).toHaveBeenCalledExactlyOnceWith("/board?task=CAM-1", {
			replace: true,
		});
		expect(showToast).toHaveBeenCalledExactlyOnceWith(
			"This card's project was archived. Unsaved changes were not kept.",
			"info",
		);
	});

	it("calls a shown card deleted only when the server says so", async () => {
		apiMock.getCard.mockRejectedValue(new Error("offline"));
		const { rerender } = show(on(1, task));
		rerender(on(1, null));
		await flush();
		expect(navigate).toHaveBeenCalledWith("/board", { replace: true });
		expect(showToast).not.toHaveBeenCalled();
	});

	it("says a shown card was deleted, but not one the member deleted", async () => {
		apiMock.getCard.mockRejectedValue(new ApiError("Not found", 404));
		const other = show(on(1, task));
		other.rerender(on(1, null));
		await flush();
		expect(showToast).toHaveBeenCalledExactlyOnceWith(
			"This card was deleted.",
			"info",
		);
		showToast.mockClear();

		const own = show(on(1, task));
		own.result.current.onSelfDelete();
		own.rerender(on(1, null));
		await flush();
		expect(showToast).not.toHaveBeenCalled();
	});

	it.each([
		["a missing card", 1, null],
		["a Subtask", 2, subtask],
	])("keeps a drawer that is open above %s", async (_what, id, found) => {
		apiMock.getCard.mockResolvedValue(task);
		route.search = "?task=CAM-9";
		route.state = { taskOverPage: true };
		show(on(id, found));
		await flush();
		expect(navigate).toHaveBeenCalledExactlyOnceWith(
			{ pathname: "/board", search: "?task=CAM-9", hash: "" },
			{ replace: true, state: { taskOverPage: true } },
		);
		route.search = "";
		route.state = null;
	});
});
