import { Download } from "lucide-react";
import { useCallback, useState } from "react";
import { api } from "../../api";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import type { ChatAttachment } from "../../types";

interface ChatAttachmentProps {
	attachment: ChatAttachment;
}

export function ChatAttachment({ attachment }: ChatAttachmentProps) {
	const [downloading, setDownloading] = useState(false);

	const handleDownload = useCallback(async () => {
		setDownloading(true);
		try {
			const blob = await api.chat.downloadAttachment(attachment.id);
			const url = URL.createObjectURL(blob);
			const anchor = document.createElement("a");
			anchor.href = url;
			anchor.download = attachment.filename;
			anchor.click();
			URL.revokeObjectURL(url);
		} finally {
			setDownloading(false);
		}
	}, [attachment.filename, attachment.id]);

	return (
		<button
			type="button"
			onClick={() => void handleDownload()}
			disabled={downloading}
			title={attachment.filename}
			className={`max-w-full ${buttonSecondaryClass}`}
		>
			<Download size={14} aria-hidden />
			<span className="truncate">{attachment.filename}</span>
		</button>
	);
}
