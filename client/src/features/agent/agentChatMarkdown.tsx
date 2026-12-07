import { proseLinkClass } from "../../shared/atomClasses";

// ReactMarkdown element styling for the agent chat transcript, split out of
// AgentChatPanel.tsx (#235). Distinct from agentMarkdown.tsx (card drawer).

export const chatMarkdownComponents = {
	h1: ({ children }: { children?: React.ReactNode }) => (
		<h1 className="text-base font-semibold text-neutral-900 mt-2 mb-1 first:mt-0">
			{children}
		</h1>
	),
	h2: ({ children }: { children?: React.ReactNode }) => (
		<h2 className="text-sm font-semibold text-neutral-900 mt-2 mb-1 first:mt-0">
			{children}
		</h2>
	),
	h3: ({ children }: { children?: React.ReactNode }) => (
		<h3 className="text-sm font-semibold text-neutral-800 mt-1.5 mb-0.5 first:mt-0">
			{children}
		</h3>
	),
	p: ({ children }: { children?: React.ReactNode }) => (
		<p className="text-sm text-neutral-800 leading-relaxed mb-1 last:mb-0">
			{children}
		</p>
	),
	ul: ({ children }: { children?: React.ReactNode }) => (
		<ul className="list-disc pl-4 mb-1 space-y-0.5 text-sm text-neutral-800">
			{children}
		</ul>
	),
	ol: ({ children, start }: { children?: React.ReactNode; start?: number }) => (
		<ol
			start={start}
			className="list-decimal pl-4 mb-1 space-y-0.5 text-sm text-neutral-800"
		>
			{children}
		</ol>
	),
	li: ({ children }: { children?: React.ReactNode }) => (
		<li className="text-sm text-neutral-800 leading-relaxed">{children}</li>
	),
	strong: ({ children }: { children?: React.ReactNode }) => (
		<strong className="font-semibold text-neutral-900">{children}</strong>
	),
	em: ({ children }: { children?: React.ReactNode }) => (
		<em className="italic text-neutral-600">{children}</em>
	),
	a: ({ href, children }: { href?: string; children?: React.ReactNode }) => (
		<a
			href={href}
			target="_blank"
			rel="noopener noreferrer"
			className={proseLinkClass}
		>
			{children}
		</a>
	),
	pre: ({ children }: { children?: React.ReactNode }) => (
		<pre className="rounded-md bg-neutral-100 border border-neutral-200 p-2 mb-1 overflow-x-auto">
			{children}
		</pre>
	),
	code: ({
		children,
		className,
	}: {
		children?: React.ReactNode;
		className?: string;
	}) => {
		// react-markdown already wraps fenced blocks in <pre> (styled below).
		const isBlock = className?.includes("language-");
		if (isBlock) {
			return (
				<code className="text-xs font-mono text-neutral-800">{children}</code>
			);
		}
		return (
			<code className="rounded bg-neutral-100 px-1 py-0.5 text-xs font-mono text-neutral-800">
				{children}
			</code>
		);
	},
	blockquote: ({ children }: { children?: React.ReactNode }) => (
		<blockquote className="border-l-2 border-primary-300 pl-2.5 py-0.5 mb-1 text-sm text-neutral-600 italic">
			{children}
		</blockquote>
	),
	hr: () => <hr className="my-1.5 border-neutral-200" />,
	table: ({ children }: { children?: React.ReactNode }) => (
		<div className="overflow-x-auto mb-1">
			<table className="w-full text-xs border-collapse">{children}</table>
		</div>
	),
	th: ({ children }: { children?: React.ReactNode }) => (
		<th className="border-b border-neutral-200 px-2 py-1 text-left text-xs font-semibold text-neutral-700">
			{children}
		</th>
	),
	td: ({ children }: { children?: React.ReactNode }) => (
		<td className="border-b border-neutral-200 px-2 py-1 text-sm text-neutral-800">
			{children}
		</td>
	),
};
