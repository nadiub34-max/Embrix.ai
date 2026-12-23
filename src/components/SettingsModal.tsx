import { Check, Gauge, Loader2, LogOut, Moon, Sun, Trash2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { VoiceSpeed } from '../hooks/useVoiceCommand';
import { changePassword, updateProfile } from '../lib/api';
import type { ToolCapabilityStatus, UserProfile } from '../types/ai';

interface SettingsModalProps {
  open: boolean;
  user: UserProfile | null;
  theme: 'dark' | 'light';
  voiceSpeed: VoiceSpeed;
  capabilities: ToolCapabilityStatus;
  onClose: () => void;
  onSetTheme: (theme: 'dark' | 'light') => void;
  onChangeVoiceSpeed: (speed: VoiceSpeed) => void;
  onOpenAuth: () => void;
  onProfileUpdated: (user: UserProfile) => void;
  onSignOut: () => Promise<void>;
  onClearAllLocalChats: () => void;
}

const VOICE_SPEED_OPTIONS: { id: VoiceSpeed; label: string; hint: string }[] = [
  { id: 'slow', label: 'Slow', hint: '0.8×' },
  { id: 'normal', label: 'Normal', hint: '1.0×' },
  { id: 'fast', label: 'Fast', hint: '1.25×' },
];

export function SettingsModal({
  open,
  user,
  theme,
  voiceSpeed,
  capabilities,
  onClose,
  onSetTheme,
  onChangeVoiceSpeed,
  onOpenAuth,
  onProfileUpdated,
  onSignOut,
  onClearAllLocalChats,
}: SettingsModalProps) {
  const [name, setName] = useState(user?.name || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPass, setSavingPass] = useState(false);
  const [passSaved, setPassSaved] = useState(false);
  const [passError, setPassError] = useState<string | null>(null);

  if (!open) return null;

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileError(null);
    setProfileSaved(false);
    try {
      const res = await updateProfile({ name: name.trim(), bio: bio.trim() });
      onProfileUpdated(res.user);
      setProfileSaved(true);
      setTimeout(() => setProfileSaved(false), 2000);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePassChange = async (e: FormEvent) => {
    e.preventDefault();
    setSavingPass(true);
    setPassError(null);
    setPassSaved(false);
    try {
      await changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setPassSaved(true);
      setTimeout(() => setPassSaved(false), 2000);
    } catch (err) {
      setPassError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setSavingPass(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div className="pakmind-modal-enter max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-emerald-600/20 bg-white p-5 text-zinc-900 shadow-2xl dark:border-[#00C878]/20 dark:bg-[#0B110F] dark:text-[#F2F7F5] sm:p-6">
        <div className="flex items-center justify-between border-b border-zinc-200/80 pb-4 dark:border-[#00C878]/15">
          <div>
            <h2 id="settings-title" className="font-display text-lg font-semibold text-zinc-900 dark:text-[#F2F7F5]">
              Settings
            </h2>
            <p className="text-xs text-zinc-500 dark:text-[#8FB5A6]">
              Theme, voice speed, account, capabilities, and history
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-zinc-500 hover:bg-emerald-50 hover:text-zinc-900 dark:text-[#86B8A5] dark:hover:bg-[#0D231A] dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Theme Section: Black & White Options */}
        <section className="mt-5">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#ECFDF5]">Theme</h3>
          <div className="mt-2.5 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onSetTheme('dark')}
              aria-pressed={theme === 'dark'}
              className={`flex min-h-[60px] items-center justify-between gap-2 rounded-2xl border px-3.5 py-3 text-left transition-colors ${
                theme === 'dark'
                  ? 'border-[#00C982] bg-[#071B13] text-[#ECFDF5] shadow-[0_0_20px_-10px_rgba(0,201,130,0.6)]'
                  : 'border-emerald-600/20 bg-emerald-50/35 text-zinc-800 hover:border-[#00C982]/50 dark:border-[#00C982]/20 dark:bg-[#0A1913] dark:text-[#C5EFE0]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#020806] text-[#00C982] ring-1 ring-[#00C982]/35">
                  <Moon className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-xs font-semibold">Black</span>
                  <span className="block text-[10px] opacity-70">Obsidian dark</span>
                </span>
              </span>
              {theme === 'dark' && <Check className="h-4 w-4 shrink-0 text-[#00C982]" />}
            </button>

            <button
              type="button"
              onClick={() => onSetTheme('light')}
              aria-pressed={theme === 'light'}
              className={`flex min-h-[60px] items-center justify-between gap-2 rounded-2xl border px-3.5 py-3 text-left transition-colors ${
                theme === 'light'
                  ? 'border-[#15803D] bg-emerald-50 text-emerald-950 shadow-[0_0_16px_-10px_rgba(21,128,61,0.45)]'
                  : 'border-emerald-600/20 bg-emerald-50/35 text-zinc-800 hover:border-[#00C982]/50 dark:border-[#00C982]/20 dark:bg-[#0A1913] dark:text-[#C5EFE0]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white text-[#15803D] ring-1 ring-emerald-600/25">
                  <Sun className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-xs font-semibold">White</span>
                  <span className="block text-[10px] opacity-70">Clean light</span>
                </span>
              </span>
              {theme === 'light' && <Check className="h-4 w-4 shrink-0 text-[#15803D]" />}
            </button>
          </div>
        </section>

        {/* Voice Speed Section: Slow / Normal / Fast */}
        <section className="mt-5 border-t border-emerald-600/15 pt-5 dark:border-[#00C982]/18">
          <div className="flex items-center gap-2">
            <Gauge className="h-4 w-4 text-[#15803D] dark:text-[#00C982]" />
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#ECFDF5]">Voice Speed</h3>
          </div>
          <p className="mt-1 text-xs text-zinc-500 dark:text-[#8FB5A6]">
            Adjusts how fast PakMind AI speaks replies aloud.
          </p>
          <div className="mt-2.5 grid grid-cols-3 gap-2 rounded-2xl border border-emerald-600/15 bg-emerald-50/40 p-1.5 dark:border-[#00C982]/18 dark:bg-[#030B08]">
            {VOICE_SPEED_OPTIONS.map((opt) => {
              const active = voiceSpeed === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeVoiceSpeed(opt.id)}
                  aria-pressed={active}
                  className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl px-2 py-1.5 transition-colors ${
                    active
                      ? 'bg-[#15803D] text-white shadow-xs dark:bg-[#00C982] dark:text-[#020806]'
                      : 'text-zinc-700 hover:bg-emerald-100/60 dark:text-[#A9DCC8] dark:hover:bg-[#0D231A]'
                  }`}
                >
                  <span className="text-xs font-semibold">{opt.label}</span>
                  <span className="text-[10px] opacity-80 tabular-nums">{opt.hint}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Account Section */}
        <section className="mt-6 space-y-4 border-t border-emerald-600/15 pt-5 dark:border-[#00C982]/18">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#ECFDF5]">Account</h3>

          {!user ? (
            <div className="rounded-2xl border border-emerald-600/18 bg-emerald-50/35 p-4 dark:border-[#00C982]/18 dark:bg-[#0A1913]">
              <p className="text-xs leading-relaxed text-zinc-600 dark:text-[#8FBFAF]">
                Sign in or create an account to save your conversations permanently across sessions.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth();
                }}
                className="mt-3 inline-flex min-h-[40px] items-center rounded-xl bg-[#15803D] px-4 text-xs font-semibold text-white hover:bg-[#169244] dark:bg-[#00C982] dark:text-[#020806] dark:hover:bg-[#19DC96]"
              >
                Sign In / Create Account
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <form
                onSubmit={handleSaveProfile}
                className="space-y-3 rounded-2xl border border-emerald-600/18 bg-emerald-50/35 p-4 dark:border-[#00C982]/18 dark:bg-[#0A1913]"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs text-zinc-500 dark:text-[#86B8A5]">{user.email}</span>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-red-50 hover:text-red-600 dark:text-[#BBD6CE] dark:hover:bg-red-950/40 dark:hover:text-red-300"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>

                <div>
                  <label htmlFor="set-name" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-[#C4EFE0]">
                    Display Name
                  </label>
                  <input
                    id="set-name"
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="h-10 w-full rounded-xl border border-emerald-600/20 bg-white px-3.5 text-sm text-zinc-900 focus:border-[#00C982] focus:outline-none dark:border-[#00C982]/25 dark:bg-[#030B08] dark:text-[#ECFDF5]"
                  />
                </div>

                <div>
                  <label htmlFor="set-bio" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-[#C4EFE0]">
                    Bio / Role
                  </label>
                  <input
                    id="set-bio"
                    type="text"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Optional"
                    className="h-10 w-full rounded-xl border border-emerald-600/20 bg-white px-3.5 text-sm text-zinc-900 focus:border-[#00C982] focus:outline-none dark:border-[#00C982]/25 dark:bg-[#030B08] dark:text-[#ECFDF5] dark:placeholder:text-[#5F8E7C]"
                  />
                </div>

                {profileError && <p className="text-xs text-red-600 dark:text-red-300">{profileError}</p>}

                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#15803D] px-4 text-xs font-semibold text-white hover:bg-[#169244] dark:bg-[#00C982] dark:text-[#020806] dark:hover:bg-[#19DC96]"
                >
                  {savingProfile ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : profileSaved ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : null}
                  <span>{profileSaved ? 'Saved' : 'Save Profile'}</span>
                </button>
              </form>

              <form
                onSubmit={handlePassChange}
                className="space-y-3 rounded-2xl border border-emerald-600/18 bg-emerald-50/35 p-4 dark:border-[#00C982]/18 dark:bg-[#0A1913]"
              >
                <h4 className="text-xs font-semibold text-zinc-800 dark:text-[#ECFDF5]">
                  Change Password
                </h4>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Current password"
                  className="h-10 w-full rounded-xl border border-emerald-600/20 bg-white px-3.5 text-sm text-zinc-900 focus:border-[#00C982] focus:outline-none dark:border-[#00C982]/25 dark:bg-[#030B08] dark:text-[#ECFDF5] dark:placeholder:text-[#5F8E7C]"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (6+ characters)"
                  className="h-10 w-full rounded-xl border border-emerald-600/20 bg-white px-3.5 text-sm text-zinc-900 focus:border-[#00C982] focus:outline-none dark:border-[#00C982]/25 dark:bg-[#030B08] dark:text-[#ECFDF5] dark:placeholder:text-[#5F8E7C]"
                />
                {passError && <p className="text-xs text-red-600 dark:text-red-300">{passError}</p>}
                <button
                  type="submit"
                  disabled={savingPass}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-600/25 bg-white px-4 text-xs font-medium text-zinc-700 hover:bg-emerald-50 dark:border-[#00C982]/25 dark:bg-[#030B08] dark:text-[#C5EFE0] dark:hover:bg-[#0F271E]"
                >
                  {savingPass ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  <span>{passSaved ? 'Password Updated' : 'Update Password'}</span>
                </button>
              </form>
            </div>
          )}
        </section>

        {/* AI Capabilities Status */}
        <section className="mt-6 border-t border-emerald-600/15 pt-5 dark:border-[#00C982]/18">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#ECFDF5]">AI Capabilities</h3>
          <div className="mt-2.5 divide-y divide-emerald-600/10 overflow-hidden rounded-2xl border border-emerald-600/18 text-xs dark:divide-[#00C982]/12 dark:border-[#00C982]/18">
            {[
              { label: 'AI Chat (English, Urdu, Roman Urdu)', ok: capabilities.chat },
              { label: 'Voice-to-Text (Microphone)', ok: true },
              { label: 'Image Uploads & Analysis (JPG, PNG, WEBP)', ok: capabilities.pdf },
              { label: 'PDF Uploads & Analysis (up to 25 MB)', ok: capabilities.pdf },
              { label: 'Website Builder (HTML/CSS/JS)', ok: capabilities.website },
              { label: 'Coding & Debugging', ok: capabilities.code },
              {
                label: `Image Generation (${capabilities.imageModel || 'gemini-3.1-flash-lite-image'})`,
                ok: capabilities.image,
                note: capabilities.image ? 'Connected' : 'Requires billed API key',
              },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between gap-2 bg-emerald-50/30 px-3.5 py-2.5 dark:bg-[#0A1913]/85"
              >
                <span className="text-zinc-800 dark:text-[#D5F5E9]">{item.label}</span>
                <span
                  className={`shrink-0 ${
                    item.ok
                      ? 'font-medium text-[#15803D] dark:text-[#00C982]'
                      : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {item.note || (item.ok ? 'Connected' : 'Not configured')}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Local History Reset */}
        {!user && (
          <section className="mt-6 border-t border-emerald-600/15 pt-5 dark:border-[#00C982]/18">
            <button
              type="button"
              onClick={() => {
                onClearAllLocalChats();
                onClose();
              }}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 text-xs font-medium text-red-700 hover:bg-red-100 dark:border-red-500/25 dark:bg-red-950/35 dark:text-red-200 dark:hover:bg-red-950/60"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear Browser Chat History</span>
            </button>
          </section>
        )}
      </div>
    </div>
  );
}
