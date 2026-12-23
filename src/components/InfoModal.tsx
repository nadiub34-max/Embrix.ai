import { HelpCircle, Info, ShieldCheck, Smartphone, X } from 'lucide-react';
import { useEffect } from 'react';
import { PakMindLogo } from './Logo';

export type InfoModalTopic = 'about' | 'help' | 'privacy' | 'app-info';

interface InfoModalProps {
  topic: InfoModalTopic | null;
  onClose: () => void;
}

export function InfoModal({ topic, onClose }: InfoModalProps) {
  useEffect(() => {
    if (!topic) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [topic, onClose]);

  if (!topic) return null;

  const meta: Record<
    InfoModalTopic,
    { title: string; subtitle: string; icon: typeof Info }
  > = {
    about: {
      title: 'About PakMind AI',
      subtitle: 'Smart. Helpful. Always here.',
      icon: Info,
    },
    help: {
      title: 'Help & Support',
      subtitle: 'Tips for getting the best experience',
      icon: HelpCircle,
    },
    privacy: {
      title: 'Privacy Policy',
      subtitle: 'How your conversations and files are handled',
      icon: ShieldCheck,
    },
    'app-info': {
      title: 'App Info',
      subtitle: 'Features, file limits, and compatibility',
      icon: Smartphone,
    },
  };

  const current = meta[topic];
  const Icon = current.icon;

  return (
    <div
      className="pakmind-fade-enter fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="info-modal-title"
      onClick={onClose}
    >
      <div
        className="pakmind-modal-enter max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-emerald-600/20 bg-white p-5 text-zinc-900 shadow-2xl dark:border-[#00C878]/20 dark:bg-[#0B110F] dark:text-[#F2F7F5] sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-emerald-600/12 pb-4 dark:border-[#00C878]/15">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-[#008F57] dark:bg-[#10241C] dark:text-[#00C878]">
              <Icon className="h-5 w-5" />
            </span>
            <div>
              <h2
                id="info-modal-title"
                className="font-display text-lg font-semibold text-zinc-900 dark:text-[#F2F7F5]"
              >
                {current.title}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-[#8FB5A6]">{current.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-[#8FB5A6] dark:hover:bg-[#14221C] dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-4 text-sm leading-relaxed text-zinc-700 dark:text-[#C8DFD6]">
          {topic === 'about' && (
            <>
              <div className="flex items-center gap-3 rounded-2xl bg-zinc-50 p-4 dark:bg-[#060B09]">
                <PakMindLogo size={40} />
                <div>
                  <div className="font-display text-base font-semibold text-zinc-900 dark:text-[#F2F7F5]">
                    PakMind AI
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-[#8FB5A6]">
                    Minimalist, mobile-first AI assistant
                  </div>
                </div>
              </div>
              <p>
                PakMind AI helps you write, learn, code, brainstorm, analyze documents and images,
                and generate visuals in one fast, distraction-free workspace.
              </p>
              <p>
                You can type naturally in English, Urdu, or Roman Urdu, dictate messages using your
                microphone, and switch effortlessly between deep black and clean light themes.
              </p>
            </>
          )}

          {topic === 'help' && (
            <div className="space-y-3.5">
              <div>
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#F2F7F5]">
                  Chat &amp; Voice Input
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-[#9FC0B2]">
                  Tap the microphone button inside the message bar and allow browser microphone
                  permission. Spoken words appear directly inside the input box so you can edit them
                  before sending. Works best in Chrome, Edge, and Safari.
                </p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#F2F7F5]">
                  Uploading Files
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-[#9FC0B2]">
                  Tap Upload File or the paperclip icon to attach PDF documents (up to 25 MB) or
                  images (JPG, JPEG, PNG, WEBP up to 10 MB). Ask follow-up questions about any
                  attached file.
                </p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#F2F7F5]">
                  Generating Images
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-[#9FC0B2]">
                  Choose Generate Image from the home screen or menu, pick an aspect ratio, and
                  describe what you want to create. Image generation requires an active billing-enabled
                  server API key.
                </p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#F2F7F5]">
                  Connection &amp; Retries
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-[#9FC0B2]">
                  Your messages are kept locally even if a request fails temporarily. Tap Retry on
                  any error notice to send the request again without losing your conversation.
                </p>
              </div>
            </div>
          )}

          {topic === 'privacy' && (
            <div className="space-y-3.5 text-xs leading-relaxed text-zinc-600 dark:text-[#A4C4B7]">
              <div>
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#F2F7F5]">
                  Local Guest History
                </h3>
                <p className="mt-1">
                  When using PakMind AI without signing in, your chat history, theme choice, and
                  voice speed preference are stored in your browser&apos;s local storage. You can
                  clear them anytime inside Settings.
                </p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#F2F7F5]">
                  Microphone &amp; Voice-to-Text
                </h3>
                <p className="mt-1">
                  Voice dictation uses your browser&apos;s built-in speech recognition API directly
                  when you tap the microphone button. PakMind AI does not store audio recordings on
                  its servers.
                </p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#F2F7F5]">
                  Files &amp; Messages
                </h3>
                <p className="mt-1">
                  Messages and uploaded PDFs or images are sent securely to the server backend solely
                  to generate your response. API credentials remain private on the server and are
                  never exposed in the browser.
                </p>
              </div>
            </div>
          )}

          {topic === 'app-info' && (
            <div className="divide-y divide-zinc-200/80 overflow-hidden rounded-2xl border border-zinc-200/80 text-xs dark:divide-[#00C878]/12 dark:border-[#00C878]/15">
              {[
                { label: 'Application', value: 'PakMind AI' },
                { label: 'Languages', value: 'English, Urdu, Roman Urdu' },
                { label: 'Voice Input', value: 'Browser Speech Recognition' },
                { label: 'Supported PDFs', value: 'Up to 25 MB' },
                { label: 'Supported Images', value: 'JPG, JPEG, PNG, WEBP (up to 10 MB)' },
                { label: 'Theme Modes', value: 'Dark & Light' },
                { label: 'History Storage', value: 'Local browser or signed-in account' },
              ].map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-4 bg-zinc-50/70 px-4 py-3 dark:bg-[#060B09]"
                >
                  <span className="text-zinc-500 dark:text-[#8FB5A6]">{row.label}</span>
                  <span className="text-right font-medium text-zinc-900 dark:text-[#F2F7F5]">
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] rounded-xl bg-[#008F57] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#007a4a] dark:bg-[#00C878] dark:text-[#021009] dark:hover:bg-[#14DA8A]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
