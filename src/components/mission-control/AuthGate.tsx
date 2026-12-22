import React, { useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { signInWithGoogle } from '../../lib/firebase';
import { Button } from '../ui/Primitives';
import { ApiClientError, missionControlApi } from './api';
import type { AuthUserDto } from './types';

interface AuthGateProps {
  onAuthenticated: (user: AuthUserDto) => void;
}

export function AuthGate({ onAuthenticated }: AuthGateProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [track, setTrack] = useState('Software Engineering');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        const res = await missionControlApi.login({ email: email.trim(), password });
        onAuthenticated(res.user);
      } else {
        const res = await missionControlApi.register({
          name: name.trim(),
          email: email.trim(),
          password,
          track: track.trim() || undefined,
        });
        onAuthenticated(res.user);
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        const detailMsg = err.details.length
          ? ` ${err.details.map((d) => d.message).join(' ')}`
          : '';
        setError(`${err.message}${detailMsg}`);
      } else {
        setError('Unable to reach the server. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
      const me = await missionControlApi.getMe();
      onAuthenticated(me.user);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Google sign-in could not be completed.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-[920px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 py-6">
      <div className="lg:col-span-5 flex flex-col justify-center">
        <div className="inline-flex items-center gap-2 text-[12px] font-medium uppercase tracking-[0.08em] text-[#60A5FA] mb-3">
          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
          LEVELUP Workspace
        </div>
        <h1 className="font-display text-[26px] font-semibold tracking-[-0.02em] text-[#ECEFF4] leading-tight">
          Sign in to access your Command Center
        </h1>
        <p className="mt-3 text-[13.5px] text-[#A0A8B8] leading-relaxed">
          Your Command Center and Mission Control share one live PostgreSQL workspace — goals,
          missions, skills, objectives, streaks, and points are isolated to your account.
        </p>

        <div className="mt-6 pt-5 border-t border-[#232836] space-y-2.5 text-[12.5px] text-[#70798C]">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#34B37E] shrink-0 mt-0.5" aria-hidden="true" />
            <span>HttpOnly server-managed sessions — no auth tokens stored in localStorage.</span>
          </div>
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#34B37E] shrink-0 mt-0.5" aria-hidden="true" />
            <span>Real-time sync between Mission Control and Command Center metrics.</span>
          </div>
        </div>
      </div>

      <div className="lg:col-span-7">
        <div className="bg-[#11151C] border border-[#232836] rounded-lg p-6">
          <div className="flex border-b border-[#232836] mb-5" role="tablist" aria-label="Authentication mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`px-4 pb-3 text-[13.5px] font-medium border-b-2 transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'border-[#3B82F6] text-[#ECEFF4]'
                  : 'border-transparent text-[#70798C] hover:text-[#A0A8B8]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`px-4 pb-3 text-[13.5px] font-medium border-b-2 transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'border-[#3B82F6] text-[#ECEFF4]'
                  : 'border-transparent text-[#70798C] hover:text-[#A0A8B8]'
              }`}
            >
              Create Account
            </button>
          </div>

          {error ? (
            <div
              role="alert"
              className="mb-4 px-3.5 py-2.5 rounded-md border border-[#DC6262]/40 bg-[#DC6262]/10 text-[13px] text-[#F08A8A]"
            >
              {error}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' ? (
              <div>
                <label htmlFor="mc-auth-name" className="block text-[12.5px] font-medium text-[#A0A8B8] mb-1.5">
                  Full name
                </label>
                <input
                  id="mc-auth-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full px-3 py-2 rounded-md bg-[#0B0D11] border border-[#232836] text-[13.5px] text-[#ECEFF4] placeholder-[#566075] focus:outline-none focus:border-[#3B82F6]"
                />
              </div>
            ) : null}

            <div>
              <label htmlFor="mc-auth-email" className="block text-[12.5px] font-medium text-[#A0A8B8] mb-1.5">
                Email address
              </label>
              <input
                id="mc-auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                className="w-full px-3 py-2 rounded-md bg-[#0B0D11] border border-[#232836] text-[13.5px] text-[#ECEFF4] placeholder-[#566075] focus:outline-none focus:border-[#3B82F6]"
              />
            </div>

            <div>
              <label htmlFor="mc-auth-password" className="block text-[12.5px] font-medium text-[#A0A8B8] mb-1.5">
                Password
              </label>
              <input
                id="mc-auth-password"
                type="password"
                required
                minLength={mode === 'register' ? 10 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'At least 10 chars, upper/lower/number' : 'Enter your password'}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                className="w-full px-3 py-2 rounded-md bg-[#0B0D11] border border-[#232836] text-[13.5px] text-[#ECEFF4] placeholder-[#566075] focus:outline-none focus:border-[#3B82F6]"
              />
            </div>

            {mode === 'register' ? (
              <div>
                <label htmlFor="mc-auth-track" className="block text-[12.5px] font-medium text-[#A0A8B8] mb-1.5">
                  Primary engineering track
                </label>
                <input
                  id="mc-auth-track"
                  type="text"
                  maxLength={80}
                  value={track}
                  onChange={(e) => setTrack(e.target.value)}
                  placeholder="Software Engineering"
                  className="w-full px-3 py-2 rounded-md bg-[#0B0D11] border border-[#232836] text-[13.5px] text-[#ECEFF4] placeholder-[#566075] focus:outline-none focus:border-[#3B82F6]"
                />
              </div>
            ) : null}

            <div className="pt-1 flex flex-col gap-3">
              <Button type="submit" variant="primary" disabled={submitting} className="w-full">
                {submitting
                  ? 'Please wait…'
                  : mode === 'login'
                  ? 'Sign In to Mission Control'
                  : 'Create Account'}
              </Button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-[#232836]" />
                <span className="shrink mx-3 text-[11.5px] uppercase tracking-[0.06em] text-[#566075]">
                  or
                </span>
                <div className="flex-grow border-t border-[#232836]" />
              </div>

              <Button
                type="button"
                variant="secondary"
                disabled={submitting}
                onClick={handleGoogleSignIn}
                className="w-full"
              >
                Continue with Google
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
