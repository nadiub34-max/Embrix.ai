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
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[#DCE7E3] bg-white p-5 text-zinc-900 shadow-2xl dark:border-[#182C26] dark:bg-[#0A1311] dark:text-[#E5F2EE] sm:p-6">
        <div className="flex items-center justify-between border-b border-[#DCE7E3] pb-4 dark:border-[#162924]">
          <div>
            <h2 id="settings-title" className="font-display text-lg font-bold text-zinc-900 dark:text-[#EFF8F5]">
              Settings
            </h2>
            <p className="text-xs text-zinc-500 dark:text-[#86A89E]">
              Appearance, account, PakMind.Ai capabilities, and history
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-zinc-500 hover:bg-teal-900/5 hover:text-zinc-900 dark:text-[#86A89E] dark:hover:bg-[#12241F] dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Appearance Section */}
        <section className="mt-5">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#EFF8F5]">Appearance</h3>
          <div className="mt-2.5 flex items-center justify-between rounded-2xl border border-[#DCE7E3] bg-[#F4F8F6] px-4 py-3 dark:border-[#182C26] dark:bg-[#0E1B17]">
            <div className="flex items-center gap-2.5">
              {theme === 'dark' ? (
                <Moon className="h-4 w-4 text-[#56BEAA]" />
              ) : (
                <Sun className="h-4 w-4 text-[#167461]" />
              )}
              <div>
                <div className="text-sm font-medium text-zinc-900 dark:text-[#EDF7F4]">Dark Mode</div>
                <div className="text-xs text-zinc-500 dark:text-[#86A89E]">
                  {theme === 'dark' ? 'Deep forest green with muted emerald accents' : 'Clean light workspace'}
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
                theme === 'dark' ? 'bg-[#1D7D69]' : 'bg-zinc-300'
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
        <section className="mt-6 space-y-4 border-t border-[#DCE7E3] pt-5 dark:border-[#162924]">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#EFF8F5]">Account</h3>

          {!user ? (
            <div className="rounded-2xl border border-[#DCE7E3] bg-[#F4F8F6] p-4 dark:border-[#182C26] dark:bg-[#0E1B17]">
              <p className="text-xs leading-relaxed text-zinc-600 dark:text-[#8EB0A6]">
                Sign in or create an account to save your conversations permanently across sessions.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth();
                }}
                className="mt-3 inline-flex min-h-[40px] items-center rounded-xl bg-[#186E5C] px-4 text-xs font-semibold text-white hover:bg-[#1E7F6B]"
              >
                Sign In / Create Account
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <form
                onSubmit={handleSaveProfile}
                className="space-y-3 rounded-2xl border border-[#DCE7E3] bg-[#F4F8F6] p-4 dark:border-[#182C26] dark:bg-[#0E1B17]"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs text-zinc-500 dark:text-[#86A89E]">{user.email}</span>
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
                  <label htmlFor="set-name" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-[#BCD6CE]">
                    Display Name
                  </label>
                  <input
                    id="set-name"
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[#D4E2DD] bg-white px-3.5 text-sm text-zinc-900 focus:border-[#247A67] focus:outline-none dark:border-[#1C342D] dark:bg-[#091210] dark:text-[#EFF8F5]"
                  />
                </div>

                <div>
                  <label htmlFor="set-bio" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-[#BCD6CE]">
                    Bio / Role
                  </label>
                  <input
                    id="set-bio"
                    type="text"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Optional"
                    className="h-10 w-full rounded-xl border border-[#D4E2DD] bg-white px-3.5 text-sm text-zinc-900 focus:border-[#247A67] focus:outline-none dark:border-[#1C342D] dark:bg-[#091210] dark:text-[#EFF8F5] dark:placeholder:text-[#5F7F76]"
                  />
                </div>

                {profileError && <p className="text-xs text-red-600 dark:text-red-300">{profileError}</p>}

                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#186E5C] px-4 text-xs font-semibold text-white hover:bg-[#1E7F6B]"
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
                className="space-y-3 rounded-2xl border border-[#DCE7E3] bg-[#F4F8F6] p-4 dark:border-[#182C26] dark:bg-[#0E1B17]"
              >
                <h4 className="text-xs font-semibold text-zinc-800 dark:text-[#DCEAE6]">
                  Change Password
                </h4>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Current password"
                  className="h-10 w-full rounded-xl border border-[#D4E2DD] bg-white px-3.5 text-sm text-zinc-900 focus:border-[#247A67] focus:outline-none dark:border-[#1C342D] dark:bg-[#091210] dark:text-[#EFF8F5] dark:placeholder:text-[#5F7F76]"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (6+ characters)"
                  className="h-10 w-full rounded-xl border border-[#D4E2DD] bg-white px-3.5 text-sm text-zinc-900 focus:border-[#247A67] focus:outline-none dark:border-[#1C342D] dark:bg-[#091210] dark:text-[#EFF8F5] dark:placeholder:text-[#5F7F76]"
                />
                {passError && <p className="text-xs text-red-600 dark:text-red-300">{passError}</p>}
                <button
                  type="submit"
                  disabled={savingPass}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#D4E2DD] bg-white px-4 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-[#1C342D] dark:bg-[#091210] dark:text-[#CFE5DE] dark:hover:bg-[#122520]"
                >
                  {savingPass ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  <span>{passSaved ? 'Password Updated' : 'Update Password'}</span>
                </button>
              </form>
            </div>
          )}
        </section>

        {/* AI Capabilities Status */}
        <section className="mt-6 border-t border-[#DCE7E3] pt-5 dark:border-[#162924]">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#EFF8F5]">AI Capabilities</h3>
          <div className="mt-2.5 divide-y divide-[#E4EFEC] overflow-hidden rounded-2xl border border-[#DCE7E3] text-xs dark:divide-[#152621] dark:border-[#182C26]">
            {[
              { label: 'AI Chat (English, Urdu, Roman Urdu)', ok: capabilities.chat },
              { label: 'Voice Commands ("AI Studio" & Mic)', ok: true },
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
                className="flex items-center justify-between gap-2 bg-[#F7FAF9] px-3.5 py-2.5 dark:bg-[#0E1B17]/80"
              >
                <span className="text-zinc-800 dark:text-[#D5EAE4]">{item.label}</span>
                <span
                  className={`shrink-0 ${
                    item.ok
                      ? 'font-medium text-[#15725F] dark:text-[#5DC2AE]'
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
          <section className="mt-6 border-t border-[#DCE7E3] pt-5 dark:border-[#162924]">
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
