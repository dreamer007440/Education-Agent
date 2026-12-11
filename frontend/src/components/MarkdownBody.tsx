import type { Components } from "react-markdown";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export type MarkdownBodyTone = "paper" | "sky" | "neutral" | "inverted";

type MarkdownBodyProps = {
  content: string;
  tone?: MarkdownBodyTone;
  className?: string;
};

/**
 * GFM Markdown：表格、任务列表、删除线、自动链接；围栏代码块与引用块带基础样式。
 * 不使用 raw HTML，避免 XSS；链接默认新窗口打开。
 */
export function MarkdownBody({ content, tone = "paper", className = "" }: MarkdownBodyProps) {
  const inverted = tone === "inverted";
  const onSky = tone === "sky";

  const prose = inverted
    ? "text-white [&_a]:text-emerald-100 [&_a:hover]:text-white"
    : onSky
      ? "text-slate-800 [&_a]:text-emerald-700 [&_a:hover]:text-emerald-900"
      : "text-slate-800 [&_a]:text-emerald-700 [&_a:hover]:text-emerald-900";

  const inlineCode = inverted
    ? "rounded bg-white/15 px-1.5 py-0.5 font-mono text-[0.9em] text-emerald-50"
    : "rounded bg-slate-200/90 px-1.5 py-0.5 font-mono text-[0.9em] text-slate-900";

  const preBox = inverted
    ? "mb-3 overflow-x-auto rounded-xl border border-white/20 bg-slate-950/80 p-4 text-sm text-slate-100 last:mb-0"
    : "mb-3 overflow-x-auto rounded-xl border border-slate-200 bg-slate-900 p-4 text-sm text-slate-100 last:mb-0";

  const blockquote = inverted
    ? "mb-3 border-l-4 border-emerald-200/70 pl-4 text-emerald-50 last:mb-0"
    : "mb-3 border-l-4 border-emerald-400/80 pl-4 text-slate-700 last:mb-0";

  const thtd = inverted ? "border border-white/20 px-3 py-2 text-left" : "border border-slate-200 px-3 py-2 text-left";

  const components: Components = {
    h1: ({ children }) => <h1 className="mb-3 text-xl font-semibold leading-snug">{children}</h1>,
    h2: ({ children }) => <h2 className="mb-2 mt-4 text-lg font-semibold leading-snug first:mt-0">{children}</h2>,
    h3: ({ children }) => <h3 className="mb-2 mt-3 text-base font-semibold leading-snug first:mt-0">{children}</h3>,
    p: ({ children }) => <p className="mb-3 leading-relaxed last:mb-0">{children}</p>,
    ul: ({ children }) => <ul className="mb-3 list-disc space-y-1 pl-5 last:mb-0">{children}</ul>,
    ol: ({ children }) => <ol className="mb-3 list-decimal space-y-1 pl-5 last:mb-0">{children}</ol>,
    li: ({ children }) => <li className="leading-relaxed">{children}</li>,
    hr: () => <hr className="my-4 border-slate-200" />,
    blockquote: ({ children }) => <blockquote className={blockquote}>{children}</blockquote>,
    a: ({ href, children }) => (
      <a
        className="underline decoration-emerald-400/70 underline-offset-2 transition hover:decoration-emerald-600"
        href={href}
        rel="noreferrer noopener"
        target="_blank"
      >
        {children}
      </a>
    ),
    table: ({ children }) => (
      <div className="mb-3 overflow-x-auto last:mb-0">
        <table className="min-w-full border-collapse text-sm">{children}</table>
      </div>
    ),
    thead: ({ children }) => <thead className={inverted ? "bg-white/10" : "bg-slate-100"}>{children}</thead>,
    tbody: ({ children }) => <tbody>{children}</tbody>,
    tr: ({ children }) => <tr className={inverted ? "odd:bg-white/5" : "odd:bg-slate-50"}>{children}</tr>,
    th: ({ children }) => <th className={`${thtd} font-semibold`}>{children}</th>,
    td: ({ children }) => <td className={thtd}>{children}</td>,
    pre: ({ children }) => <pre className={preBox}>{children}</pre>,
    code: (props) => {
      const { className, children, ...rest } = props;
      const inline = Boolean((props as { inline?: boolean }).inline);
      if (inline) {
        return (
          <code className={inlineCode} {...rest}>
            {children}
          </code>
        );
      }
      return (
        <code className={`block w-full font-mono text-[13px] leading-relaxed text-slate-100 ${className ?? ""}`} {...rest}>
          {children}
        </code>
      );
    },
    strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  };

  const trimmed = content.trim();
  if (!trimmed) {
    return null;
  }

  return (
    <div className={`markdown-body text-sm ${prose} ${className}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {trimmed}
      </ReactMarkdown>
    </div>
  );
}
