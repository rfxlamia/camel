import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ModalDialog } from "../../shared/ModalDialog";
import { FocusSwitchDialog } from "./FocusSwitchDialog";

afterEach(cleanup);

// The task drawer has the "Focus on this task" button (#600).
it("closes only the focus question on Escape", () => {
	const onCancel = vi.fn();
	const onClose = vi.fn();
	render(
		<ModalDialog title="CA-1" busy={false} onClose={onClose}>
			<FocusSwitchDialog
				onConfirm={() => {}}
				onCancel={onCancel}
				pending={false}
			/>
		</ModalDialog>,
	);
	fireEvent.keyDown(screen.getByRole("button", { name: "Cancel" }), {
		key: "Escape",
	});
	expect(onCancel).toHaveBeenCalledOnce();
	expect(onClose).not.toHaveBeenCalled();
});
