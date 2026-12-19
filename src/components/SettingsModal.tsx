import { Check, Loader2, LogOut, Trash2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { changePassword, updateProfile } from '../lib/api';
import type { ToolCapabilityStatus, UserProfile } from '../types/ai';

interface SettingsModalProps {
  open: boolean;
  user: UserProfile | null;
  capabilities: ToolCapabilityStatus;
  onClose: () => void;
  onOpenAuth: () => void;
  onProfileUpdated: (user: UserProfile) => void;
  onSignOut: () => Promise<void>;
  onClearAllLocalChats: () => void;
}

export function SettingsModal({
  open,
  user,
  capabilities,
  onClose,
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div>
            <h2 id="settings-title" className="font-display text-lg font-bold text-slate-900">
              Settings
            </h2>
            <p className="text-xs text-slate-500">Account, AI capabilities, and history</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Account Section */}
        <section className="mt-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">Account</h3>

          {!user ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs leading-relaxed text-slate-600">
                Sign in or create an account to save your conversations permanently across sessions.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth();
                }}
                className="mt-3 inline-flex min-h-[40px] items-center rounded-full bg-blue-600 px-4 text-xs font-medium text-white hover:bg-blue-700"
              >
                Sign In / Create Account
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <form onSubmit={handleSaveProfile} className="space-y-3 rounded-2xl border border-slate-200 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-500">{user.email}</span>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-slate-600 hover:bg-red-50 hover:text-red-600"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>

                <div>
                  <label htmlFor="set-name" className="mb-1 block text-xs font-medium text-slate-700">
                    Display Name
                  </label>
                  <input
                    id="set-name"
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="h-10 w-full rounded-2xl border border-slate-200 px-3.5 text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="set-bio" className="mb-1 block text-xs font-medium text-slate-700">
                    Bio / Role
                  </label>
                  <input
                    id="set-bio"
                    type="text"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Optional"
                    className="h-10 w-full rounded-2xl border border-slate-200 px-3.5 text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>

                {profileError && <p className="text-xs text-red-600">{profileError}</p>}

                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-blue-600 px-4 text-xs font-medium text-white hover:bg-blue-700"
                >
                  {savingProfile ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : profileSaved ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : null}
                  <span>{profileSaved ? 'Saved' : 'Save Profile'}</span>
                </button>
              </form>

              <form onSubmit={handlePassChange} className="space-y-3 rounded-2xl border border-slate-200 p-4">
                <h4 className="text-xs font-semibold text-slate-800">Change Password</h4>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Current password"
                  className="h-10 w-full rounded-2xl border border-slate-200 px-3.5 text-sm focus:border-blue-500 focus:outline-none"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (6+ characters)"
                  className="h-10 w-full rounded-2xl border border-slate-200 px-3.5 text-sm focus:border-blue-500 focus:outline-none"
                />
                {passError && <p className="text-xs text-red-600">{passError}</p>}
                <button
                  type="submit"
                  disabled={savingPass}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {savingPass ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  <span>{passSaved ? 'Password Updated' : 'Update Password'}</span>
                </button>
              </form>
            </div>
          )}
        </section>

        {/* AI Capabilities Status */}
        <section className="mt-6 border-t border-slate-200 pt-5">
          <h3 className="text-sm font-semibold text-slate-900">AI Capabilities</h3>
          <div className="mt-2.5 divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 text-xs">
            {[
              { label: 'AI Chat & Reasoning', ok: capabilities.chat },
              { label: 'Website Builder (HTML/CSS/JS)', ok: capabilities.website },
              { label: 'Coding & Debugging', ok: capabilities.code },
              { label: 'Writing & Content Creation', ok: capabilities.writer },
              { label: 'PDF Upload & Analysis', ok: capabilities.pdf },
              {
                label: 'Image Generation',
                ok: capabilities.image,
                note: capabilities.image ? 'Connected' : 'Requires image API key',
              },
            ].map((item) => (
              <div key={item.label} className="flex items-center justify-between px-3.5 py-2.5">
                <span className="text-slate-800">{item.label}</span>
                <span className={item.ok ? 'font-medium text-blue-600' : 'text-amber-700'}>
                  {item.note || (item.ok ? 'Connected' : 'Not configured')}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Local History Reset */}
        {!user && (
          <section className="mt-6 border-t border-slate-200 pt-5">
            <button
              type="button"
              onClick={() => {
                onClearAllLocalChats();
                onClose();
              }}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-red-200 bg-red-50 px-4 text-xs font-medium text-red-700 hover:bg-red-100"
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
