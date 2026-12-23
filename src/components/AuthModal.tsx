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
      <div className="pakmind-modal-enter w-full max-w-md rounded-3xl border border-emerald-600/20 bg-white p-6 text-zinc-900 shadow-2xl dark:border-[#00C878]/20 dark:bg-[#0B110F] dark:text-[#F2F7F5]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="auth-modal-title" className="font-display text-xl font-semibold text-zinc-900 dark:text-[#F2F7F5]">
              {mode === 'signin' ? 'Sign in to PakMind AI' : 'Create your account'}
            </h2>
            <p className="mt-1 text-xs text-zinc-600 dark:text-[#8FB5A6]">
              {mode === 'signin'
                ? 'Access your saved chats and profile.'
                : 'Save chats, documents, websites, and code across sessions.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-xl p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-[#8FB5A6] dark:hover:bg-[#10201A] dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-zinc-100 p-1 dark:bg-[#050A08]">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError(null);
            }}
            className={`h-9 rounded-lg text-xs font-medium transition-colors ${
              mode === 'signin'
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-[#12261E] dark:text-[#F2F7F5]'
                : 'text-zinc-600 dark:text-[#84AA9B]'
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
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-[#12261E] dark:text-[#F2F7F5]'
                : 'text-zinc-600 dark:text-[#84AA9B]'
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-name" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-[#C8DFD6]">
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
                className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3.5 text-sm text-zinc-900 focus:border-[#00C878] focus:outline-none dark:border-[#00C878]/20 dark:bg-[#050A08] dark:text-[#F2F7F5] dark:placeholder:text-[#5F8677]"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-[#C8DFD6]">
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3.5 text-sm text-zinc-900 focus:border-[#00C878] focus:outline-none dark:border-[#00C878]/20 dark:bg-[#050A08] dark:text-[#F2F7F5] dark:placeholder:text-[#5F8677]"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-[#C8DFD6]">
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
              className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3.5 text-sm text-zinc-900 focus:border-[#00C878] focus:outline-none dark:border-[#00C878]/20 dark:bg-[#050A08] dark:text-[#F2F7F5] dark:placeholder:text-[#5F8677]"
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
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#008F57] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#007a4a] disabled:opacity-60 dark:bg-[#00C878] dark:text-[#021009] dark:hover:bg-[#14DA8A]"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{mode === 'signin' ? 'Sign In' : 'Create Account'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
