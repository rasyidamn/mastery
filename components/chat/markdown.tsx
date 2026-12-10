import { memo, type ReactElement } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import { CopyButton } from "@/components/chat/copy-button";
import { cn } from "@/lib/utils";

function codeText(node: unknown): string {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(codeText).join("");
  if (node && typeof node === "object" && "props" in node) {
    return codeText((node as ReactElement<{ children?: unknown }>).props.children);
  }
  return "";
}

const components: Components = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
  // Blok kode: label bahasa + tombol salin.
  pre: ({ children }) => {
    const child = Array.isArray(children) ? children[0] : children;
    const className = (child as ReactElement<{ className?: string }> | undefined)?.props?.className ?? "";
    const lang = /language-([\w+-]+)/.exec(className)?.[1];
    const text = codeText(children).replace(/\n$/, "");
    return (
      <div className="not-prose group/code my-4 overflow-hidden rounded-xl border bg-muted/40">
        <div className="flex items-center justify-between border-b bg-muted/60 py-1 pr-1 pl-3">
          <span className="font-mono text-xs text-muted-foreground">{lang ?? "kode"}</span>
          <CopyButton text={text} showLabel label="Salin" />
        </div>
        <pre className="overflow-x-auto p-3 font-mono text-[0.8125rem] leading-relaxed">{children}</pre>
      </div>
    );
  },
  table: ({ children }) => (
    <div className="my-4 overflow-x-auto rounded-lg border">
      <table className="my-0">{children}</table>
    </div>
  ),
};

/** Render Markdown jawaban AI. HTML mentah tidak dirender (aman dari XSS). */
export const Markdown = memo(function Markdown({ text, className }: { text: string; className?: string }) {
  return (
    <div
      className={cn(
        "prose prose-neutral max-w-none text-[0.9375rem] leading-7 dark:prose-invert",
        "prose-headings:font-semibold prose-headings:tracking-tight prose-h1:text-xl prose-h2:text-lg prose-h3:text-base",
        "prose-p:my-3 prose-ul:my-3 prose-ol:my-3 prose-li:my-1 prose-li:marker:text-muted-foreground",
        "prose-code:rounded-md prose-code:bg-muted prose-code:px-1.5 prose-code:py-0.5 prose-code:text-[0.85em] prose-code:font-normal prose-code:before:content-none prose-code:after:content-none",
        "prose-pre:m-0 prose-pre:bg-transparent prose-pre:p-0 prose-pre:text-foreground [&_pre_code]:bg-transparent [&_pre_code]:p-0",
        "prose-a:text-primary prose-a:underline-offset-4 prose-th:px-3 prose-td:px-3",
        "[&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
        className,
      )}
    >
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
});
