import { Download, Pencil } from 'lucide-react';
import { useState } from 'react';
import type { ThumbnailArtifact } from '../types/ai';

interface ThumbnailCardProps {
  thumbnail: ThumbnailArtifact;
}

export function ThumbnailCard({ thumbnail }: ThumbnailCardProps) {
  const [headline, setHeadline] = useState(thumbnail.headline);
  const [kicker, setKicker] = useState(thumbnail.kicker);
  const [subtitle, setSubtitle] = useState(thumbnail.subtitle);
  const [editing, setEditing] = useState(false);

  const handleDownloadPng = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, 1280, 720);
    grad.addColorStop(0, thumbnail.bgStart);
    grad.addColorStop(1, thumbnail.bgEnd);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1280, 720);

    // Clean geometric accent shapes
    ctx.fillStyle = thumbnail.accentColor;
    ctx.globalAlpha = 0.22;
    ctx.beginPath();
    ctx.arc(1080, 170, 260, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(190, 640, 190, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Accent bar
    ctx.fillStyle = thumbnail.accentColor;
    ctx.fillRect(88, 170, 120, 10);

    // Kicker
    ctx.fillStyle = thumbnail.accentColor;
    ctx.font = '700 30px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
    ctx.fillText(kicker.toUpperCase(), 88, 240);

    // Headline with clean word wrapping
    ctx.fillStyle = thumbnail.textColor;
    ctx.font = '800 84px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
    const words = headline.split(/\s+/);
    const lines: string[] = [];
    let currentLine = '';
    for (const word of words) {
      const test = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(test).width > 1060 && currentLine) {
        lines.push(currentLine);
        currentLine = word;
      } else {
        currentLine = test;
      }
    }
    if (currentLine) lines.push(currentLine);

    let y = 350;
    for (const line of lines.slice(0, 3)) {
      ctx.fillText(line, 88, y);
      y += 98;
    }

    // Subtitle
    ctx.globalAlpha = 0.85;
    ctx.font = '500 34px "DM Sans", system-ui, -apple-system, sans-serif';
    ctx.fillText(subtitle, 88, Math.min(y + 24, 635));
    ctx.globalAlpha = 1;

    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${headline.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'thumbnail'}-1280x720.png`;
    a.click();
  };

  return (
    <div className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0A101E]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#0D1528]">
        <span className="text-xs font-medium text-slate-600 tabular-nums dark:text-slate-300">
          Thumbnail · 1280×720 (16:9)
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0A101E] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>{editing ? 'Done' : 'Edit Text'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPng}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-500"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download PNG</span>
          </button>
        </div>
      </div>

      {editing && (
        <div className="grid grid-cols-1 gap-2.5 border-b border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-[#0A101E] sm:grid-cols-3">
          <input
            type="text"
            value={kicker}
            onChange={(e) => setKicker(e.target.value)}
            placeholder="Top label"
            className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-[#0F172A] dark:text-white"
          />
          <input
            type="text"
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
            placeholder="Main headline"
            className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-[#0F172A] dark:text-white"
          />
          <input
            type="text"
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            placeholder="Subtitle"
            className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-[#0F172A] dark:text-white"
          />
        </div>
      )}

      {/* Responsive 16:9 Preview */}
      <div className="bg-slate-100 p-3 dark:bg-[#050811]">
        <div
          className="relative flex aspect-video w-full flex-col justify-center overflow-hidden rounded-xl p-6 sm:p-8"
          style={{
            background: `linear-gradient(135deg, ${thumbnail.bgStart}, ${thumbnail.bgEnd})`,
            color: thumbnail.textColor,
          }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full opacity-20"
            style={{ backgroundColor: thumbnail.accentColor }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-16 left-8 h-36 w-36 rounded-full opacity-15"
            style={{ backgroundColor: thumbnail.accentColor }}
          />
          <div
            className="relative mb-3 h-1.5 w-14 rounded-full"
            style={{ backgroundColor: thumbnail.accentColor }}
          />
          <div
            className="relative text-[11px] font-bold tracking-wider uppercase sm:text-xs"
            style={{ color: thumbnail.accentColor }}
          >
            {kicker}
          </div>
          <div className="relative mt-1.5 font-display text-xl font-extrabold leading-tight sm:text-3xl">
            {headline}
          </div>
          <div className="relative mt-2 text-xs opacity-85 sm:text-sm">{subtitle}</div>
        </div>
      </div>
    </div>
  );
}
