import { Check, Loader2, LogOut, Moon, Sun, Trash2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { changePassword, updateProfile } from '../lib/api';
import type { ToolCapabilityStatus, UserProfile } from '../types/ai';

interface SettingsModalProps {
  open: boolean;
  user: UserProfile | null;
  theme: 'dark' | 'light';
  capabilities: ToolCapabilityStatus;
  onClose: () => void;
  onToggleTheme: () => void;
  onOpenAuth: () => void;
  onProfileUpdated: (user: UserProfile) => void;
  onSignOut: () => Promise<void>;
  onClearAllLocalChats: () => void;
}

export function SettingsModal({
  open,
  user,
  theme,
  capabilities,
  onClose,
  onToggleTheme,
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-zinc-200 bg-white p-5 text-zinc-900 shadow-2xl dark:border-zinc-800 dark:bg-[#111416] dark:text-zinc-100 sm:p-6">
        <div className="flex items-center justify-between border-b border-zinc-200 pb-4 dark:border-zinc-800">
          <div>
            <h2 id="settings-title" className="font-display text-lg font-bold text-zinc-900 dark:text-white">
              Settings
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Appearance, account, PakMind.Ai capabilities, and history
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Appearance Section */}
        <section className="mt-5">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">Appearance</h3>
          <div className="mt-2.5 flex items-center justify-between rounded-2xl border border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-zinc-800 dark:bg-[#171B1E]">
            <div className="flex items-center gap-2.5">
              {theme === 'dark' ? (
                <Moon className="h-4 w-4 text-emerald-400" />
              ) : (
                <Sun className="h-4 w-4 text-emerald-600" />
              )}
              <div>
                <div className="text-sm font-medium text-zinc-900 dark:text-white">Dark Mode</div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                  {theme === 'dark' ? 'Dark charcoal with emerald accents' : 'Clean light workspace'}
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={theme === 'dark'}
              aria-label="Toggle dark mode"
              onClick={onToggleTheme}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                theme === 'dark' ? 'bg-emerald-600' : 'bg-zinc-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                  theme === 'dark' ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </section>

        {/* Account Section */}
        <section className="mt-6 space-y-4 border-t border-zinc-200 pt-5 dark:border-zinc-800">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">Account</h3>

          {!user ? (
            <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-[#171B1E]">
              <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                Sign in or create an account to save your conversations permanently across sessions.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth();
                }}
                className="mt-3 inline-flex min-h-[40px] items-center rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                Sign In / Create Account
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <form
                onSubmit={handleSaveProfile}
                className="space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50/50 p-4 dark:border-zinc-800 dark:bg-[#171B1E]"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">{user.email}</span>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-red-50 hover:text-red-600 dark:text-zinc-300 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>

                <div>
                  <label htmlFor="set-name" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Display Name
                  </label>
                  <input
                    id="set-name"
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3.5 text-sm text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-[#111416] dark:text-white"
                  />
                </div>

                <div>
                  <label htmlFor="set-bio" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Bio / Role
                  </label>
                  <input
                    id="set-bio"
                    type="text"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Optional"
                    className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3.5 text-sm text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-[#111416] dark:text-white dark:placeholder:text-zinc-500"
                  />
                </div>

                {profileError && <p className="text-xs text-red-600 dark:text-red-400">{profileError}</p>}

                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500"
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
                className="space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50/50 p-4 dark:border-zinc-800 dark:bg-[#171B1E]"
              >
                <h4 className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  Change Password
                </h4>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Current password"
                  className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3.5 text-sm text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-[#111416] dark:text-white dark:placeholder:text-zinc-500"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (6+ characters)"
                  className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3.5 text-sm text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-[#111416] dark:text-white dark:placeholder:text-zinc-500"
                />
                {passError && <p className="text-xs text-red-600 dark:text-red-400">{passError}</p>}
                <button
                  type="submit"
                  disabled={savingPass}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-4 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-[#111416] dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  {savingPass ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  <span>{passSaved ? 'Password Updated' : 'Update Password'}</span>
                </button>
              </form>
            </div>
          )}
        </section>

        {/* AI Capabilities Status */}
        <section className="mt-6 border-t border-zinc-200 pt-5 dark:border-zinc-800">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">AI Capabilities</h3>
          <div className="mt-2.5 divide-y divide-zinc-100 overflow-hidden rounded-2xl border border-zinc-200 text-xs dark:divide-zinc-800/80 dark:border-zinc-800">
            {[
              { label: 'AI Chat (English, Urdu, Roman Urdu)', ok: capabilities.chat },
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
                className="flex items-center justify-between gap-2 bg-zinc-50/40 px-3.5 py-2.5 dark:bg-[#171B1E]/70"
              >
                <span className="text-zinc-800 dark:text-zinc-200">{item.label}</span>
                <span
                  className={`shrink-0 ${
                    item.ok
                      ? 'font-medium text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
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
          <section className="mt-6 border-t border-zinc-200 pt-5 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => {
                onClearAllLocalChats();
                onClose();
              }}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 text-xs font-medium text-red-700 hover:bg-red-100 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70"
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
