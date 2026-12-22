import JSZip from 'jszip';
import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  Maximize2,
  Monitor,
  Smartphone,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { WebsiteArtifact } from '../types/ai';

interface WebsitePreviewCardProps {
  website: WebsiteArtifact;
}

export function WebsitePreviewCard({ website }: WebsitePreviewCardProps) {
  const [tab, setTab] = useState<'preview' | 'code'>('preview');
  const [fileTab, setFileTab] = useState<'indexHtml' | 'stylesCss' | 'scriptJs'>('indexHtml');
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [fullscreen, setFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(website[fileTab]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard access denied
    }
  };

  const handleDownloadHtml = () => {
    const blob = new Blob([website.previewHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${website.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'website'}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadZip = async () => {
    const zip = new JSZip();
    zip.file('index.html', website.indexHtml);
    zip.file('styles.css', website.stylesCss);
    zip.file('script.js', website.scriptJs);
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${website.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'website'}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="mt-3 overflow-hidden rounded-2xl border border-emerald-600/20 bg-white dark:border-[#00C982]/20 dark:bg-[#040D09]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-600/15 bg-emerald-50/50 px-3.5 py-2.5 dark:border-[#00C982]/18 dark:bg-[#07150F]">
          <div className="flex items-center gap-1 rounded-xl bg-emerald-100/70 p-0.5 dark:bg-[#0B2219]">
            <button
              type="button"
              onClick={() => setTab('preview')}
              className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-[10px] px-3 text-xs font-medium transition-colors ${
                tab === 'preview'
                  ? 'bg-white text-zinc-900 shadow-xs dark:bg-[#103023] dark:text-[#ECFDF5]'
                  : 'text-zinc-600 dark:text-[#7EB29E]'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Live Website</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('code')}
              className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-[10px] px-3 text-xs font-medium transition-colors ${
                tab === 'code'
                  ? 'bg-white text-zinc-900 shadow-xs dark:bg-[#103023] dark:text-[#ECFDF5]'
                  : 'text-zinc-600 dark:text-[#7EB29E]'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>Code</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {tab === 'preview' && (
              <>
                <div className="hidden items-center gap-0.5 rounded-xl border border-emerald-600/20 bg-white p-0.5 dark:border-[#00C982]/22 dark:bg-[#06110D] sm:flex">
                  <button
                    type="button"
                    onClick={() => setViewport('desktop')}
                    aria-label="Desktop preview"
                    className={`rounded-lg p-1.5 ${
                      viewport === 'desktop'
                        ? 'bg-emerald-100/80 text-[#15803D] dark:bg-[#0E291E] dark:text-[#00C982]'
                        : 'text-zinc-500 dark:text-[#78AA98]'
                    }`}
                  >
                    <Monitor className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewport('mobile')}
                    aria-label="Mobile preview"
                    className={`rounded-lg p-1.5 ${
                      viewport === 'mobile'
                        ? 'bg-emerald-100/80 text-[#15803D] dark:bg-[#0E291E] dark:text-[#00C982]'
                        : 'text-zinc-500 dark:text-[#78AA98]'
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setFullscreen(true)}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-emerald-600/20 bg-white px-3 text-xs font-medium text-zinc-700 hover:bg-emerald-50 dark:border-[#00C982]/22 dark:bg-[#06110D] dark:text-[#C5EFE0] dark:hover:bg-[#0D231A]"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span>Full Screen</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleDownloadHtml}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-emerald-600/20 bg-white px-3 text-xs font-medium text-zinc-700 hover:bg-emerald-50 dark:border-[#00C982]/22 dark:bg-[#06110D] dark:text-[#C5EFE0] dark:hover:bg-[#0D231A]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>HTML</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadZip}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-emerald-600/20 bg-white px-3 text-xs font-medium text-zinc-700 hover:bg-emerald-50 dark:border-[#00C982]/22 dark:bg-[#06110D] dark:text-[#C5EFE0] dark:hover:bg-[#0D231A]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>ZIP</span>
            </button>
          </div>
        </div>

        {tab === 'preview' ? (
          <div className="flex justify-center bg-emerald-50/40 p-2.5 dark:bg-[#020806] sm:p-3">
            <iframe
              title={website.title}
              sandbox="allow-scripts"
              srcDoc={website.previewHtml}
              className={`h-[480px] rounded-xl border border-emerald-600/20 bg-white transition-all dark:border-[#00C982]/20 ${
                viewport === 'mobile' ? 'w-[360px] max-w-full' : 'w-full'
              }`}
            />
          </div>
        ) : (
          <div className="bg-[#030A07] text-[#E6FCF3]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-3.5 py-2">
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'indexHtml', label: 'index.html' },
                    { id: 'stylesCss', label: 'styles.css' },
                    { id: 'scriptJs', label: 'script.js' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFileTab(item.id)}
                    className={`rounded-lg px-2.5 py-1 font-mono text-xs ${
                      fileTab === item.id ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="max-h-[400px] overflow-auto p-4 font-mono text-xs leading-relaxed">
              <code>{website[fileTab]}</code>
            </pre>
          </div>
        )}
      </div>

      {fullscreen && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-white dark:bg-[#020806]"
          role="dialog"
          aria-modal="true"
          aria-label={`${website.title} full screen preview`}
        >
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-emerald-600/20 px-4 dark:border-[#00C982]/20">
            <span className="truncate font-display text-sm font-semibold text-zinc-900 dark:text-[#ECFDF5]">
              {website.title}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadHtml}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-600/20 px-3.5 text-xs font-medium text-zinc-700 hover:bg-emerald-50 dark:border-[#00C982]/25 dark:text-[#C5EFE0] dark:hover:bg-[#0D231A]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download HTML</span>
              </button>
              <button
                type="button"
                onClick={() => setFullscreen(false)}
                aria-label="Exit full screen preview"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-600/20 text-zinc-700 hover:bg-emerald-50 dark:border-[#00C982]/25 dark:text-[#C5EFE0] dark:hover:bg-[#0D231A]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
          <div className="flex-1 bg-emerald-50/40 p-2 dark:bg-[#020806] sm:p-3">
            <iframe
              title={`${website.title} full screen`}
              sandbox="allow-scripts"
              srcDoc={website.previewHtml}
              className="h-full w-full rounded-xl border border-emerald-600/20 bg-white dark:border-[#00C982]/20"
            />
          </div>
        </div>
      )}
    </>
  );
}
