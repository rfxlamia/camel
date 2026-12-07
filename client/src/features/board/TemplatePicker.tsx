import { tagClass } from "../../shared/atomClasses";
import LoadingCamel from "../../shared/LoadingCamel";
import SuccessAnimation from "../../shared/SuccessAnimation";
import { TEMPLATE_COLUMN_PALETTES } from "./columnColors";
import type { TemplateColumn, WorkspaceTemplate } from "./templates";

type TemplatePickerProps = {
	templates: WorkspaceTemplate[];
	state: "idle" | "loading" | "success";
	onApply: (template: WorkspaceTemplate) => void;
	onStartBlank: () => void;
};

function ColumnPreview({ column }: { column: TemplateColumn }) {
	const palette = TEMPLATE_COLUMN_PALETTES[column.color];
	return (
		<div
			className={`rounded-md border border-transparent px-2 py-1.5 ${palette.className}`}
		>
			<div className="flex items-center gap-1.5">
				<span
					className="h-2.5 w-2.5 shrink-0 rounded-full border border-neutral-300/60"
					style={{ backgroundColor: palette.swatch }}
					title={palette.label}
					aria-hidden
				/>
				<span className="text-xs font-medium text-neutral-900">
					{column.title}
				</span>
				{column.wipLimit != null && (
					<span className="rounded-full bg-neutral-200 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-neutral-600">
						WIP {column.wipLimit}
					</span>
				)}
				{column.isDone && (
					<span className={`bg-success-100 text-success-900 ${tagClass}`}>
						Done
					</span>
				)}
			</div>
			<p className="mt-1 text-[10px] leading-snug text-neutral-600">
				{column.policy}
			</p>
		</div>
	);
}

function TemplateCard({
	template,
	disabled,
	onApply,
}: {
	template: WorkspaceTemplate;
	disabled: boolean;
	onApply: (template: WorkspaceTemplate) => void;
}) {
	return (
		<article className="flex w-64 shrink-0 flex-col rounded-md border border-neutral-200 bg-white p-4 shadow-sm">
			<h3 className="text-base font-semibold text-neutral-900">
				{template.name}
			</h3>
			<p className="mt-0.5 text-sm text-neutral-600">{template.tagline}</p>
			<div className="mt-3 flex flex-col gap-1.5">
				{template.columns.map((column) => (
					<ColumnPreview key={column.title} column={column} />
				))}
			</div>
			<button
				type="button"
				disabled={disabled}
				onClick={() => onApply(template)}
				className="mt-4 w-full bg-ink px-3 py-2 text-sm text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow,translate] hover:bg-neutral-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:bg-neutral-100 disabled:text-neutral-500 disabled:shadow-none disabled:translate-y-0 disabled:cursor-not-allowed"
			>
				Use this template
			</button>
		</article>
	);
}

export default function TemplatePicker({
	templates,
	state,
	onApply,
	onStartBlank,
}: TemplatePickerProps) {
	const applyDisabled = state === "loading";

	if (state === "loading") {
		return (
			<div className="flex flex-col items-center justify-center gap-3 py-12">
				<LoadingCamel size={88} />
				<p className="text-sm text-neutral-600">Building your board…</p>
			</div>
		);
	}

	if (state === "success") {
		return (
			<div className="flex flex-col items-center justify-center gap-3 py-12">
				<SuccessAnimation size={88} />
				<p className="max-w-md text-center text-sm text-neutral-600">
					Your board is ready — edit any column anytime to fit your workflow.
				</p>
			</div>
		);
	}

	return (
		<div className="flex flex-col gap-6">
			<div className="flex gap-4 overflow-x-auto pb-2">
				{templates.map((template) => (
					<TemplateCard
						key={template.id}
						template={template}
						disabled={applyDisabled}
						onApply={onApply}
					/>
				))}
			</div>
			<div className="flex justify-center">
				<button
					type="button"
					onClick={onStartBlank}
					className="rounded-full px-4 py-2 text-sm font-medium text-primary-600 hover:bg-primary-100 hover:text-primary-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
				>
					Start blank instead
				</button>
			</div>
		</div>
	);
}
