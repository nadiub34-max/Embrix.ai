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
      <div className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0A101E]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#0D1528]">
          <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-0.5 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setTab('preview')}
              className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-[10px] px-3 text-xs font-medium transition-colors ${
                tab === 'preview'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#19253F] dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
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
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#19253F] dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>Code</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {tab === 'preview' && (
              <>
                <div className="hidden items-center gap-0.5 rounded-xl border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-[#0A101E] sm:flex">
                  <button
                    type="button"
                    onClick={() => setViewport('desktop')}
                    aria-label="Desktop preview"
                    className={`rounded-lg p-1.5 ${
                      viewport === 'desktop'
                        ? 'bg-blue-50 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400'
                        : 'text-slate-500 dark:text-slate-400'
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
                        ? 'bg-blue-50 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setFullscreen(true)}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0A101E] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span>Full Screen</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleDownloadHtml}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0A101E] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              <span>HTML</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadZip}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0A101E] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              <span>ZIP</span>
            </button>
          </div>
        </div>

        {tab === 'preview' ? (
          <div className="flex justify-center bg-slate-100 p-2.5 dark:bg-[#050811] sm:p-3">
            <iframe
              title={website.title}
              sandbox="allow-scripts"
              srcDoc={website.previewHtml}
              className={`h-[480px] rounded-xl border border-slate-200 bg-white transition-all dark:border-slate-800 ${
                viewport === 'mobile' ? 'w-[360px] max-w-full' : 'w-full'
              }`}
            />
          </div>
        ) : (
          <div className="bg-[#070D1A] text-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3.5 py-2">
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
                      fileTab === item.id ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-blue-400" />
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
          className="fixed inset-0 z-50 flex flex-col bg-white dark:bg-[#050811]"
          role="dialog"
          aria-modal="true"
          aria-label={`${website.title} full screen preview`}
        >
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
            <span className="truncate font-display text-sm font-semibold text-slate-900 dark:text-white">
              {website.title}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadHtml}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download HTML</span>
              </button>
              <button
                type="button"
                onClick={() => setFullscreen(false)}
                aria-label="Exit full screen preview"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
          <div className="flex-1 bg-slate-100 p-2 dark:bg-[#050811] sm:p-3">
            <iframe
              title={`${website.title} full screen`}
              sandbox="allow-scripts"
              srcDoc={website.previewHtml}
              className="h-full w-full rounded-xl border border-slate-200 bg-white dark:border-slate-800"
            />
          </div>
        </div>
      )}
    </>
  );
}
