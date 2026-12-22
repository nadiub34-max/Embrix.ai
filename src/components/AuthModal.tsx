import { Loader2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { signIn, signUp } from '../lib/api';
import type { UserProfile } from '../types/ai';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (user: UserProfile) => void;
}

export function AuthModal({ open, onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === 'signup'
          ? await signUp({ name: name.trim(), email: email.trim(), password })
          : await signIn({ email: email.trim(), password });
      onAuthenticated(res.user);
      onClose();
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md rounded-3xl border border-emerald-600/20 bg-white p-6 text-zinc-900 shadow-2xl dark:border-[#00C982]/25 dark:bg-[#06110D] dark:text-[#ECFDF5]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="auth-modal-title" className="font-display text-xl font-bold text-zinc-900 dark:text-[#ECFDF5]">
              {mode === 'signin' ? 'Sign in to PakMind.Ai' : 'Create your account'}
            </h2>
            <p className="mt-1 text-xs text-zinc-600 dark:text-[#86B8A5]">
              {mode === 'signin'
                ? 'Access your saved creations and profile.'
                : 'Save websites, chats, documents, and code across sessions.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-xl p-2 text-zinc-500 hover:bg-emerald-50 hover:text-zinc-900 dark:text-[#86B8A5] dark:hover:bg-[#0D231A] dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-emerald-100/60 p-1 dark:bg-[#091A13]">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError(null);
            }}
            className={`h-9 rounded-lg text-xs font-medium transition-colors ${
              mode === 'signin'
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-[#0E291E] dark:text-[#ECFDF5]'
                : 'text-zinc-600 dark:text-[#7EB29E]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className={`h-9 rounded-lg text-xs font-medium transition-colors ${
              mode === 'signup'
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-[#0E291E] dark:text-[#ECFDF5]'
                : 'text-zinc-600 dark:text-[#7EB29E]'
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-name" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-[#C4EFE0]">
                Full Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                minLength={2}
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ayesha Khan"
                className="h-10 w-full rounded-xl border border-emerald-600/20 bg-white px-3.5 text-sm text-zinc-900 focus:border-[#00C982] focus:outline-none dark:border-[#00C982]/25 dark:bg-[#030B08] dark:text-[#ECFDF5] dark:placeholder:text-[#5F8E7C]"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-[#C4EFE0]">
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="h-10 w-full rounded-xl border border-emerald-600/20 bg-white px-3.5 text-sm text-zinc-900 focus:border-[#00C982] focus:outline-none dark:border-[#00C982]/25 dark:bg-[#030B08] dark:text-[#ECFDF5] dark:placeholder:text-[#5F8E7C]"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-[#C4EFE0]">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              className="h-10 w-full rounded-xl border border-emerald-600/20 bg-white px-3.5 text-sm text-zinc-900 focus:border-[#00C982] focus:outline-none dark:border-[#00C982]/25 dark:bg-[#030B08] dark:text-[#ECFDF5] dark:placeholder:text-[#5F8E7C]"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-500/25 dark:bg-red-950/35 dark:text-red-200"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#00C982] to-[#15803D] px-5 text-sm font-semibold text-[#020806] transition-opacity hover:opacity-95 disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{mode === 'signin' ? 'Sign In' : 'Create Account'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
