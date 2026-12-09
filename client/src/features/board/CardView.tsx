import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { converter } from "culori";
import {
	Calendar,
	Check,
	Folder,
	ListChecks,
	MessageSquare,
	Signpost,
} from "lucide-react";
import { memo } from "react";
import { tagClass } from "../../shared/atomClasses";
import {
	formatDueDate,
	isCardDone,
	isDueOverdue,
} from "../../shared/boardViewUtils";
import { CardEditingIndicator } from "../../shared/CardEditingIndicator";
import { UserAvatar } from "../../shared/UserAvatar";
import type { Card } from "../../types";
import { orderCardAttachments } from "./cardAttachmentUtils";

interface Props {
	card: Card;
	onOpen: (card: Card) => void;
}

const toOklch = converter("oklch");

// Choose a hue without separating the brief's validated background and text pairs.
const labelPalette = [
	{ hue: 40, className: "bg-cat-peach-200 text-cat-peach-700" },
	{ hue: 90, className: "bg-cat-butter-200 text-cat-butter-700" },
	{ hue: 165, className: "bg-cat-mint-200 text-cat-mint-700" },
	{ hue: 240, className: "bg-cat-sky-200 text-cat-sky-700" },
	{ hue: 290, className: "bg-cat-lavender-200 text-cat-lavender-700" },
	{ hue: 355, className: "bg-cat-rose-200 text-cat-rose-700" },
];

function labelColorClasses(colour: string): string {
	const color = toOklch(colour);
	if (
		!color ||
		color.h === undefined ||
		color.c < 0.0001 ||
		color.alpha === 0
	) {
		return "bg-neutral-100 text-neutral-600";
	}

	const hue = ((color.h % 360) + 360) % 360;
	let nearest = labelPalette[0];
	let nearestDistance = Infinity;
	for (const category of labelPalette) {
		const angle = Math.abs(hue - category.hue);
		const distance = Math.min(angle, 360 - angle);
		if (distance < nearestDistance) {
			nearest = category;
			nearestDistance = distance;
		}
	}
	return nearest.className;
}

function CardPropertyBadge({
	icon: Icon,
	label,
	name,
}: {
	icon: typeof Folder;
	label: string;
	name: string;
}) {
	return (
		<span
			className={`${tagClass} max-w-full min-w-0 gap-1.5 bg-neutral-100 text-neutral-700`}
			title={`${label}: ${name}`}
		>
			<Icon size={12} className="shrink-0" aria-hidden />
			<span className="sr-only">{label}: </span>
			<span className="truncate">{name}</span>
		</span>
	);
}

export function CardBody({ card }: { card: Card }) {
	const done = isCardDone(card);
	const overdue = isDueOverdue(card);
	const commentCount = card.commentCount ?? 0;
	const checklist = card.checklist ?? { done: 0, total: 0 };
	const labels = card.labels ?? [];
	const projectName = card.projectName?.trim();
	const phaseName = card.phaseName?.trim();
	const attachments = orderCardAttachments(card.attachments ?? []);
	const cover = attachments[0];
	const extraCount = attachments.length - 1;
	return (
		<>
			<CardEditingIndicator cardId={card.id} />
			{(labels.length > 0 || card.key) && (
				<div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
					{labels.map((label) => (
						<span
							key={label.id}
							className={`${tagClass} max-w-full break-all text-[12px]! ${labelColorClasses(label.colour)}`}
						>
							{label.name}
						</span>
					))}
					{card.key && (
						<span className="ml-auto max-w-full break-all font-mono text-[11px] leading-tight text-neutral-600 tabular-nums">
							{card.key}
						</span>
					)}
				</div>
			)}
			<div className="flex items-start gap-2">
				<p
					className={`min-w-0 flex-1 break-words text-md font-semibold ${
						done ? "text-neutral-600" : "text-ink"
					}`}
				>
					{card.title}
				</p>
				{done && (
					<span
						className="mt-px flex size-4 shrink-0 items-center justify-center rounded-full bg-success-100 text-success-900"
						title="Done"
						aria-label="Done"
					>
						<Check size={11} strokeWidth={3} aria-hidden />
					</span>
				)}
			</div>
			{card.description.trim() && (
				<p className="mt-1 line-clamp-3 whitespace-pre-line break-words text-sm text-neutral-600">
					{card.description}
				</p>
			)}
			{(projectName || phaseName) && (
				<div className="mt-2 flex flex-wrap gap-1.5">
					{projectName && (
						<CardPropertyBadge
							icon={Folder}
							label="Project"
							name={projectName}
						/>
					)}
					{phaseName && (
						<CardPropertyBadge icon={Signpost} label="Phase" name={phaseName} />
					)}
				</div>
			)}
			{cover && (
				<div className="relative mt-2 overflow-hidden rounded-sm border border-neutral-200 bg-neutral-100">
					<img
						key={cover.id}
						src={cover.thumbnailUrl}
						alt={`Attachment preview for ${card.title}`}
						title="Card attachment"
						className="h-24 w-full object-cover"
						onError={(event) => {
							const image = event.currentTarget;
							if (image.dataset.fallbackAttempted === "true") return;
							image.dataset.fallbackAttempted = "true";
							image.src = cover.originalUrl;
						}}
					/>
					{extraCount > 0 && (
						<span
							className="absolute top-1.5 right-1.5 rounded-full bg-neutral-900 px-1.5 py-0.5 text-[10px] font-semibold text-white tabular-nums"
							aria-label={`${extraCount} more attachments`}
						>
							+{extraCount}
						</span>
					)}
				</div>
			)}
			{(card.dueDate ||
				card.assignees.length > 0 ||
				commentCount > 0 ||
				checklist.total > 0) && (
				<div className="mt-2 flex flex-wrap items-center gap-2">
					{card.dueDate && (
						<span
							className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-sm font-medium ${
								overdue
									? "bg-error-100 text-error-900"
									: "bg-neutral-100 text-neutral-600"
							}`}
							title={overdue ? "Overdue" : "Due date"}
						>
							<Calendar size={11} aria-hidden />
							{formatDueDate(card.dueDate)}
						</span>
					)}
					{checklist.total > 0 && (
						<span
							className="inline-flex items-center gap-1 text-sm tabular-nums text-neutral-600"
							aria-label={`Checklist: ${checklist.done} of ${checklist.total} done`}
						>
							<ListChecks size={11} aria-hidden />
							{checklist.done}/{checklist.total}
						</span>
					)}
					{commentCount > 0 && (
						<span
							className="inline-flex items-center gap-1 text-sm text-neutral-600"
							aria-label={`${commentCount} ${commentCount === 1 ? "comment" : "comments"}`}
						>
							<MessageSquare size={11} aria-hidden />
							{commentCount}
						</span>
					)}
					{card.assignees.length > 0 && (
						<div className="ml-auto flex -space-x-1.5">
							{card.assignees.slice(0, 3).map((assignee) => (
								<UserAvatar
									key={assignee.id}
									userId={assignee.id}
									name={assignee.displayName}
									size={24}
									className="border-2 border-white"
									title={`Assigned to ${assignee.displayName}`}
									label={`Assigned to ${assignee.displayName}`}
								/>
							))}
							{card.assignees.length > 3 && (
								<span
									className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full border-2 border-white bg-neutral-200 px-1 text-[9px] font-semibold text-neutral-700"
									title={card.assignees
										.slice(3)
										.map((a) => a.displayName)
										.join(", ")}
								>
									+{card.assignees.length - 3}
								</span>
							)}
						</div>
					)}
				</div>
			)}
		</>
	);
}

export default memo(CardView);

function CardView({ card, onOpen }: Props) {
	const {
		attributes,
		listeners,
		setNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({
		id: `card-${card.id}`,
		data: { type: "card", card },
	});

	return (
		<div
			ref={setNodeRef}
			style={{
				transform: CSS.Transform.toString(transform),
				transition,
			}}
			{...attributes}
			{...listeners}
			onClick={() => onOpen(card)}
			onKeyDown={(event) => {
				listeners?.onKeyDown?.(event);
				if (
					!isDragging &&
					event.target === event.currentTarget &&
					event.key === "Enter"
				) {
					event.preventDefault();
					onOpen(card);
				}
			}}
			className={`group relative cursor-grab touch-none rounded-lg border border-neutral-200 bg-white py-2.5 pr-3 pl-3.5 shadow-md transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-px hover:border-neutral-300 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 active:cursor-grabbing ${
				isDragging ? "opacity-40" : ""
			}`}
		>
			<CardBody card={card} />
		</div>
	);
}
