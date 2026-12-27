// What is open inside a modal dialog closes before the dialog does (#600).
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { type ReactNode, useRef, useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { FocusSwitchDialog } from "../features/focus/FocusSwitchDialog";
import ImageUploadPopover from "./ImageUploadPopover";
import { ModalDialog } from "./ModalDialog";
import { TrackerPropertyPicker } from "./TrackerPropertyPicker";

afterEach(cleanup);

const onClose = vi.fn();
const inDrawer = (children: ReactNode) => {
	onClose.mockClear();
	render(
		<ModalDialog title="CA-1" busy={false} placement="right" onClose={onClose}>
			{children}
		</ModalDialog>,
	);
};
const drawer = () => screen.getByRole("dialog", { name: "CA-1" });

function Picker({ variant }: { variant?: "inline" }) {
	const [open, setOpen] = useState(true);
	return (
		<TrackerPropertyPicker
			placeholder="Labels"
			triggerLabel="Labels"
			icon={null}
			searchPlaceholder="Find"
			options={[{ id: "1", label: "Bug", selected: false }]}
			open={open}
			onOpenChange={setOpen}
			onSelect={() => {}}
			multiple
			variant={variant}
		/>
	);
}
function Upload() {
	const anchorRef = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	return (
		<>
			<button ref={anchorRef} type="button" onClick={() => setOpen(true)}>
				Add images
			</button>
			<ImageUploadPopover
				open={open}
				anchorRef={anchorRef}
				onFilesSelected={() => {}}
				onClose={() => setOpen(false)}
			/>
		</>
	);
}

it.each([
	undefined,
	"inline" as const,
])("closes only a picker (%s) on Escape, wherever its focus is", (variant) => {
	inDrawer(<Picker variant={variant} />);
	const option = screen.getByRole("option", { name: /Bug/ });
	expect(drawer().contains(option)).toBe(true);
	const onDocumentKey = vi.fn();
	document.addEventListener("keydown", onDocumentKey);
	fireEvent.keyDown(option, { key: "Escape" });
	document.removeEventListener("keydown", onDocumentKey);
	expect(screen.queryByRole("option")).toBeNull();
	expect(onClose).not.toHaveBeenCalled();
	expect(onDocumentKey).not.toHaveBeenCalled();
	fireEvent.keyDown(screen.getByRole("button", { name: "Labels" }), {
		key: "Escape",
	});
	expect(onClose).toHaveBeenCalledOnce();
});

it("keeps the upload inside, and stays open when its file chooser is cancelled", () => {
	inDrawer(<Upload />);
	fireEvent.click(screen.getByRole("button", { name: "Add images" }));
	const upload = screen.getByRole("dialog", { name: "Upload images" });
	expect(drawer().contains(upload)).toBe(true);
	fireEvent(
		upload.querySelector("input") as HTMLElement,
		new Event("cancel", { bubbles: true }),
	);
	expect(onClose).not.toHaveBeenCalled();
	fireEvent(drawer(), new Event("cancel", { cancelable: true }));
	expect(onClose).toHaveBeenCalledOnce();
});

it("closes only the focus question on Escape", () => {
	const onCancel = vi.fn();
	inDrawer(
		<FocusSwitchDialog
			onConfirm={() => {}}
			onCancel={onCancel}
			pending={false}
		/>,
	);
	fireEvent.keyDown(screen.getByRole("button", { name: "Cancel" }), {
		key: "Escape",
	});
	expect(onCancel).toHaveBeenCalledOnce();
	expect(onClose).not.toHaveBeenCalled();
});
