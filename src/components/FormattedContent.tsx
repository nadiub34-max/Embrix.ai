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
          className="rounded-md bg-emerald-50 px-1.5 py-0.5 font-mono text-[0.86em] text-[#15803D] dark:bg-[#0B231A] dark:text-[#5FF5C0]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <strong key={i} className="font-semibold text-zinc-950 dark:text-[#ECFDF5]">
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
            className="text-[#15803D] underline underline-offset-2 hover:text-[#166534] dark:text-[#00C982] dark:hover:text-[#6EE7B7]"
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
    <div className="my-3 overflow-hidden rounded-2xl border border-emerald-600/20 bg-[#030A07] text-[#E6FCF3] dark:border-[#00C982]/22">
      <div className="flex items-center justify-between border-b border-[#00C982]/15 bg-[#07150F] px-4 py-2 text-xs text-[#7DB8A2]">
        <span className="font-mono">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex min-h-[30px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-[#BBE8D7] transition-colors hover:bg-[#0E291E] hover:text-white"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-[#00C982]" /> : <Copy className="h-3.5 w-3.5" />}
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
    <div className="space-y-3 text-[15px] leading-relaxed break-words text-zinc-800 dark:text-[#DCEAE6]">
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
                className="list-disc space-y-1.5 pl-5 text-zinc-800 dark:text-[#DCEAE6]"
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
                className="list-decimal space-y-1.5 pl-5 text-zinc-800 dark:text-[#DCEAE6]"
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
                className="my-3 overflow-hidden overflow-x-auto rounded-2xl border border-emerald-600/20 dark:border-[#00C982]/20"
              >
                <table className="w-full border-collapse text-left text-sm tabular-nums">
                  <thead className="bg-emerald-50/70 text-xs font-semibold text-zinc-700 dark:bg-[#091A13] dark:text-[#D5F5E9]">
                    <tr>
                      {headers.map((h, hIdx) => (
                        <th
                          key={hIdx}
                          className="border-b border-emerald-600/15 px-3.5 py-2.5 dark:border-[#00C982]/18"
                        >
                          {renderInline(h)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-600/10 bg-white dark:divide-[#00C982]/12 dark:bg-[#040D09]">
                    {rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-emerald-50/40 dark:hover:bg-[#081A13]">
                        {headers.map((_, cIdx) => (
                          <td key={cIdx} className="px-3.5 py-2 text-zinc-700 dark:text-[#BCE7D6]">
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
            elements.push(<hr key={key} className="my-3 border-emerald-600/15 dark:border-[#00C982]/18" />);
            continue;
          }

          if (line.startsWith('> ')) {
            flushLists(key);
            elements.push(
              <blockquote
                key={key}
                className="rounded-2xl border border-emerald-600/18 bg-emerald-50/50 px-4 py-2.5 text-sm text-zinc-700 dark:border-[#00C982]/22 dark:bg-[#081A13] dark:text-[#BCE7D6]"
              >
                {renderInline(line.slice(2))}
              </blockquote>
            );
            continue;
          }

          if (line.startsWith('### ')) {
            flushLists(key);
            elements.push(
              <h4 key={key} className="pt-1.5 text-base font-semibold text-zinc-900 dark:text-[#ECFDF5]">
                {renderInline(line.slice(4))}
              </h4>
            );
            continue;
          }
          if (line.startsWith('## ')) {
            flushLists(key);
            elements.push(
              <h3 key={key} className="pt-1.5 text-lg font-semibold text-zinc-900 dark:text-[#ECFDF5]">
                {renderInline(line.slice(3))}
              </h3>
            );
            continue;
          }
          if (line.startsWith('# ')) {
            flushLists(key);
            elements.push(
              <h2 key={key} className="pt-1.5 text-xl font-semibold text-zinc-900 dark:text-[#ECFDF5]">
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
            <p key={key} className="text-zinc-800 dark:text-[#DCF5EB]">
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
