import { Check, Copy } from 'lucide-react';
import { memo, useState, type ReactNode } from 'react';

interface FormattedContentProps {
  text: string;
}

function renderInline(text: string): ReactNode[] {
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g);
  return tokens.map((part, i) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code
          key={i}
          className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[0.86em] text-blue-700 dark:bg-slate-800/90 dark:text-blue-300"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <strong key={i} className="font-semibold text-slate-950 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length >= 3 && !part.startsWith('**')) {
      return (
        <em key={i} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const [, label, href] = linkMatch;
      const safeHref = /^https?:\/\//i.test(href) ? href : undefined;
      if (safeHref) {
        return (
          <a
            key={i}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-600 underline underline-offset-2 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
          >
            {label}
          </a>
        );
      }
      return <span key={i}>{label}</span>;
    }
    return <span key={i}>{part}</span>;
  });
}

function CodeBlock({ code, language }: { code: string; language: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard access denied
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-2xl border border-slate-200 bg-[#070D1A] text-slate-100 dark:border-slate-800">
      <div className="flex items-center justify-between border-b border-slate-800/90 bg-[#0B1222] px-4 py-2 text-xs text-slate-400">
        <span className="font-mono">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex min-h-[30px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-blue-400" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[13px] leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  return /^\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?$/.test(trimmed);
}

export const FormattedContent = memo(function FormattedContent({ text }: FormattedContentProps) {
  const segments = text.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-3 text-[15px] leading-relaxed text-slate-800 break-words dark:text-slate-200">
      {segments.map((segment, segIdx) => {
        if (segment.startsWith('```') && segment.endsWith('```')) {
          const inner = segment.slice(3, -3);
          const firstNewline = inner.indexOf('\n');
          const language = firstNewline !== -1 ? inner.slice(0, firstNewline).trim() : '';
          const code = firstNewline !== -1 ? inner.slice(firstNewline + 1) : inner;
          return <CodeBlock key={segIdx} code={code.trimEnd()} language={language} />;
        }

        const lines = segment.split('\n');
        const elements: ReactNode[] = [];
        let listItems: string[] = [];
        let orderedItems: string[] = [];

        const flushLists = (keyPrefix: string) => {
          if (listItems.length > 0) {
            elements.push(
              <ul
                key={`${keyPrefix}-ul`}
                className="list-disc space-y-1.5 pl-5 text-slate-800 dark:text-slate-200"
              >
                {listItems.map((item, idx) => (
                  <li key={idx}>{renderInline(item)}</li>
                ))}
              </ul>
            );
            listItems = [];
          }
          if (orderedItems.length > 0) {
            elements.push(
              <ol
                key={`${keyPrefix}-ol`}
                className="list-decimal space-y-1.5 pl-5 text-slate-800 dark:text-slate-200"
              >
                {orderedItems.map((item, idx) => (
                  <li key={idx}>{renderInline(item)}</li>
                ))}
              </ol>
            );
            orderedItems = [];
          }
        };

        for (let i = 0; i < lines.length; i++) {
          const line = lines[i].trimEnd();
          const key = `${segIdx}-${i}`;

          if (!line.trim()) {
            flushLists(key);
            continue;
          }

          // Markdown table detection
          if (
            line.includes('|') &&
            i + 1 < lines.length &&
            isTableSeparator(lines[i + 1])
          ) {
            flushLists(key);
            const headers = parseTableRow(line);
            const rows: string[][] = [];
            i += 2;
            while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
              rows.push(parseTableRow(lines[i]));
              i++;
            }
            i -= 1;

            elements.push(
              <div
                key={key}
                className="my-3 overflow-hidden overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800"
              >
                <table className="w-full border-collapse text-left text-sm tabular-nums">
                  <thead className="bg-slate-50 text-xs font-semibold text-slate-700 dark:bg-[#0A101E] dark:text-slate-200">
                    <tr>
                      {headers.map((h, hIdx) => (
                        <th
                          key={hIdx}
                          className="border-b border-slate-200 px-3.5 py-2.5 dark:border-slate-800"
                        >
                          {renderInline(h)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800/70 dark:bg-[#070C17]">
                    {rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/35">
                        {headers.map((_, cIdx) => (
                          <td key={cIdx} className="px-3.5 py-2 text-slate-700 dark:text-slate-300">
                            {renderInline(row[cIdx] ?? '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
            continue;
          }

          if (line.trim() === '---' || line.trim() === '***') {
            flushLists(key);
            elements.push(<hr key={key} className="my-3 border-slate-200 dark:border-slate-800" />);
            continue;
          }

          if (line.startsWith('> ')) {
            flushLists(key);
            elements.push(
              <blockquote
                key={key}
                className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-700 dark:border-slate-800 dark:bg-[#0A101E] dark:text-slate-300"
              >
                {renderInline(line.slice(2))}
              </blockquote>
            );
            continue;
          }

          if (line.startsWith('### ')) {
            flushLists(key);
            elements.push(
              <h4 key={key} className="pt-1.5 text-base font-semibold text-slate-900 dark:text-white">
                {renderInline(line.slice(4))}
              </h4>
            );
            continue;
          }
          if (line.startsWith('## ')) {
            flushLists(key);
            elements.push(
              <h3 key={key} className="pt-1.5 text-lg font-semibold text-slate-900 dark:text-white">
                {renderInline(line.slice(3))}
              </h3>
            );
            continue;
          }
          if (line.startsWith('# ')) {
            flushLists(key);
            elements.push(
              <h2 key={key} className="pt-1.5 text-xl font-semibold text-slate-900 dark:text-white">
                {renderInline(line.slice(2))}
              </h2>
            );
            continue;
          }

          const bulletMatch = line.match(/^[-*]\s+(.+)$/);
          if (bulletMatch) {
            if (orderedItems.length > 0) flushLists(key);
            listItems.push(bulletMatch[1]);
            continue;
          }

          const numMatch = line.match(/^\d+\.\s+(.+)$/);
          if (numMatch) {
            if (listItems.length > 0) flushLists(key);
            orderedItems.push(numMatch[1]);
            continue;
          }

          flushLists(key);
          elements.push(
            <p key={key} className="text-slate-800 dark:text-slate-200">
              {renderInline(line)}
            </p>
          );
        }

        flushLists(`${segIdx}-end`);
        return (
          <div key={segIdx} className="space-y-2">
            {elements}
          </div>
        );
      })}
    </div>
  );
});
