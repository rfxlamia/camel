import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);
const showToast = vi.fn();
vi.mock("../../shared/ToastContext", () => ({
	useShowToast: () => showToast,
}));

import { ApiError } from "../../api";
import { apiMock, resetApiMock } from "../../shared/apiMock.test-support";
import { EstimateAskDialog } from "./EstimateAskDialog";
import type { AskablePerson, AskScope } from "./trackerEstimateApi";

const person = (
	id: number,
	displayName: string,
	more: Partial<AskablePerson> = {},
): AskablePerson => ({
	id,
	username: displayName.toLowerCase(),
	displayName,
	missing: 1,
	asked: 0,
	dueDate: null,
	...more,
});
const budi = person(1, "Budi");
const citra = person(2, "Citra", { missing: 3 });
const maya = person(3, "Maya", { asked: 1, dueDate: "2026-12-28" });
const onAsked = vi.fn();
const onClose = vi.fn();

const answer = (...people: AskablePerson[]) =>
	apiMock.listAskablePeople.mockResolvedValue({ people });
const open = (scope: AskScope = { key: "CA-1" }) =>
	render(
		<EstimateAskDialog
			workspaceId={7}
			scope={scope}
			onAsked={onAsked}
			onClose={onClose}
		/>,
	);
const box = (name: string) =>
	screen.findByRole<HTMLInputElement>("checkbox", { name });
const submit = () =>
	fireEvent.submit(screen.getByLabelText("Deadline").closest("form")!);
const refuse = (
	status: number,
	message: string,
	fieldErrors?: Record<string, string>,
) =>
	apiMock.askForEstimates.mockRejectedValueOnce(
		new ApiError(message, status, undefined, undefined, fieldErrors as never),
	);

beforeEach(() => {
	answer(budi, citra, maya);
	apiMock.askForEstimates.mockResolvedValue({ people: [] });
});
afterEach(() => {
	cleanup();
	resetApiMock();
	vi.clearAllMocks();
});

it("chooses whoever was not asked yet, and says what is missing", async () => {
	open();
	screen.getByText("Loading…");
	expect((await box("Budi")).checked).toBe(true);
	expect((await box("Citra")).checked).toBe(true);
	expect((await box("Maya")).checked).toBe(false);
	expect(
		within(screen.getByRole("list"))
			.getAllByRole("listitem")
			.map(({ textContent }) => textContent),
	).toEqual([
		"Budi1 estimate missing",
		"Citra3 estimates missing",
		"Maya1 estimate missing. Asked, by 28 Dec",
	]);
	expect(apiMock.listAskablePeople).toHaveBeenCalledWith(7, { key: "CA-1" });
});

it("chooses someone who was asked for only a part of it", async () => {
	answer(person(4, "Adi", { missing: 3, asked: 2 }));
	open();
	expect((await box("Adi")).checked).toBe(true);
	screen.getByText("3 estimates missing. Asked for 2");
});

it("asks the chosen people once, with the deadline", async () => {
	open({ sprintId: 61 });
	fireEvent.click(await box("Citra"));
	fireEvent.click(await box("Maya"));
	fireEvent.change(screen.getByLabelText("Deadline"), {
		target: { value: "2026-12-30" },
	});
	submit();
	submit();
	await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
	expect(apiMock.askForEstimates.mock.calls).toEqual([
		[7, { sprintId: 61 }, { userIds: [1, 3], dueDate: "2026-12-30" }],
	]);
	expect(showToast).toHaveBeenCalledWith("Asked Budi and Maya.", "success");
	expect(onAsked).toHaveBeenCalledTimes(1);
});

it("asks without a deadline", async () => {
	open();
	await box("Budi");
	submit();
	await waitFor(() => expect(onClose).toHaveBeenCalled());
	expect(apiMock.askForEstimates).toHaveBeenCalledWith(
		7,
		{ key: "CA-1" },
		{ userIds: [1, 2], dueDate: null },
	);
});

it("needs somebody, and a whole date", async () => {
	open();
	fireEvent.click(await box("Budi"));
	fireEvent.click(await box("Citra"));
	submit();
	expect((await screen.findByRole("alert")).textContent).toBe(
		"Choose at least one person.",
	);
	fireEvent.click(await box("Budi"));
	expect(screen.queryByRole("alert")).toBeNull();
	const due = screen.getByLabelText("Deadline");
	Object.defineProperty(due, "validity", { value: { badInput: true } });
	submit();
	screen.getByText("Enter a full date, or leave it empty.");
	expect(document.activeElement).toBe(due);
	expect(apiMock.askForEstimates).not.toHaveBeenCalled();
});

it("shows a refused deadline at its field, and keeps the choices", async () => {
	open();
	fireEvent.click(await box("Citra"));
	refuse(400, "Too late.", { dueDate: "The deadline has passed." });
	submit();
	await screen.findByText("The deadline has passed.");
	const due = screen.getByLabelText("Deadline");
	expect(due.getAttribute("aria-invalid")).toBe("true");
	expect(document.activeElement).toBe(due);
	expect((await box("Citra")).checked).toBe(false);
	expect(onClose).not.toHaveBeenCalled();
});

it("leaves out whoever answered meanwhile", async () => {
	open();
	fireEvent.click(await box("Budi"));
	fireEvent.click(await box("Budi"));
	answer(citra);
	refuse(400, "None of these people.", { userIds: "None of these people." });
	submit();
	await screen.findByText("None of these people.");
	await waitFor(() =>
		expect(screen.queryByRole("checkbox", { name: "Budi" })).toBeNull(),
	);
	submit();
	await waitFor(() => expect(onClose).toHaveBeenCalled());
	expect(apiMock.askForEstimates).toHaveBeenLastCalledWith(
		7,
		{ key: "CA-1" },
		{ userIds: [2], dueDate: null },
	);
});

it("tells why it cannot ask, and stays open", async () => {
	open();
	await box("Budi");
	refuse(409, "This sprint has ended and cannot change.");
	submit();
	expect((await screen.findByRole("alert")).textContent).toBe(
		"This sprint has ended and cannot change.",
	);
	apiMock.askForEstimates.mockRejectedValueOnce(new TypeError("offline"));
	submit();
	await screen.findByText("Couldn't ask. Check your connection and try again.");
	expect(onClose).not.toHaveBeenCalled();
});

it("loads again after a failure, and says when there is nobody", async () => {
	apiMock.listAskablePeople.mockRejectedValueOnce(new TypeError("offline"));
	open();
	expect((await screen.findByRole("alert")).textContent).toContain(
		"Couldn't load who can be asked.",
	);
	answer();
	fireEvent.click(screen.getByRole("button", { name: "Try again" }));
	await screen.findByText(/^Nobody to ask\./);
	expect(screen.queryByRole("button", { name: "Ask" })).toBeNull();
});
