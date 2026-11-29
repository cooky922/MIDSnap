import { useState } from 'react';
import { Camera, Lock, LogIn, Sparkles, User } from 'lucide-react';
import { api } from '../lib/api';
import type { AuthUser } from '../types';
import { BikiniBottomBackdrop } from './BikiniBottomBackdrop';

interface LoginPageProps {
  onAuthenticated: (user: AuthUser) => void;
}

export function LoginPage({ onAuthenticated }: LoginPageProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setError('Please enter your username and password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api<{ user: AuthUser }>('POST', '/api/auth/login', {
        username: cleanUser,
        password,
      });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center px-4 py-10">
      <BikiniBottomBackdrop />

      <div className="relative w-full max-w-md pt-4">
        {/* MIDSnap Title + Bikini Bottom Decorations on top of the Sign-In Card */}
        <div className="relative mb-5 flex flex-col items-center justify-center select-none">
          {/* Left Floating Pink Jellyfish */}
          <svg
            aria-hidden="true"
            viewBox="0 0 64 64"
            className="animate-jelly-float absolute -top-4 left-2 sm:left-4 h-12 w-12 text-[#f472b6] drop-shadow-[0_3px_0_#0f2942]"
            style={{ ['--dur' as string]: '7s', ['--delay' as string]: '0s' }}
          >
            <path
              d="M14 28 C14 13 50 13 50 28 C50 33 44 35 32 35 C20 35 14 33 14 28 Z"
              fill="currentColor"
              stroke="#0f2942"
              strokeWidth="2.8"
            />
            <circle cx="25" cy="24" r="2.2" fill="#fdf2f8" />
            <circle cx="38" cy="21" r="1.6" fill="#fdf2f8" />
            <path
              d="M22 35 Q18 46 23 55 M32 35 Q36 47 31 57 M42 35 Q46 46 40 54"
              fill="none"
              stroke="#f472b6"
              strokeWidth="3.4"
              strokeLinecap="round"
            />
          </svg>

          {/* Left Sea Flower */}
          <svg
            aria-hidden="true"
            viewBox="-60 -60 120 120"
            className="animate-flower-idle absolute -bottom-2 left-8 sm:left-11 h-10 w-10 text-[#22d3ee] drop-shadow-[0_2px_0_#0f2942]"
            style={{ ['--dur' as string]: '6.5s', ['--delay' as string]: '-1.5s' }}
          >
            <g fill="none" stroke="currentColor" strokeWidth="9" strokeLinejoin="round" strokeLinecap="round">
              <path d="M0-14 C-18-50 18-50 0-14 M13-4 C48-22 50 16 13-4 M8 11 C38 40 4 56 8 11 M-8 11 C-4 56 -38 40 -8 11 M-13-4 C-50 16 -48-22 -13-4" />
              <circle cx="0" cy="0" r="10" fill="#fde047" />
            </g>
          </svg>

          {/* Right Camera Badge */}
          <div
            aria-hidden="true"
            className="animate-bubble-idle absolute -top-3 right-3 sm:right-5 flex h-11 w-11 rotate-6 items-center justify-center rounded-2xl border-2 border-[#0f2942] sponge-btn-yellow text-[#0f2942] shadow-[0_4px_0_#0f2942]"
            style={{ ['--dur' as string]: '5.5s', ['--delay' as string]: '-1s' }}
          >
            <Camera className="h-5 w-5 stroke-[2.5]" />
          </div>

          {/* Right Sea Flower + Sparkle + Bubble */}
          <svg
            aria-hidden="true"
            viewBox="-60 -60 120 120"
            className="animate-flower-idle absolute -bottom-2 right-9 sm:right-12 h-9 w-9 text-[#fb7185] drop-shadow-[0_2px_0_#0f2942]"
            style={{ ['--dur' as string]: '7.5s', ['--delay' as string]: '-3s' }}
          >
            <g fill="none" stroke="currentColor" strokeWidth="9" strokeLinejoin="round" strokeLinecap="round">
              <path d="M0-14 C-18-50 18-50 0-14 M13-4 C48-22 50 16 13-4 M8 11 C38 40 4 56 8 11 M-8 11 C-4 56 -38 40 -8 11 M-13-4 C-50 16 -48-22 -13-4" />
              <circle cx="0" cy="0" r="10" fill="#fde047" />
            </g>
          </svg>

          <span
            aria-hidden="true"
            className="animate-bubble-idle absolute top-1 left-16 h-4 w-4 rounded-full border-2 border-white/80 bg-white/30"
            style={{ ['--dur' as string]: '4.5s', ['--delay' as string]: '-0.5s' }}
          />
          <Sparkles
            aria-hidden="true"
            className="animate-pulse absolute -top-2 right-16 h-5 w-5 text-[#fde047] drop-shadow-[0_2px_0_#0f2942]"
          />

          {/* Main MIDSnap Title with 3D Extruded Depth */}
          <h1 className="sponge-title-hero relative z-10 text-center text-5xl sm:text-6xl -rotate-1">
            MIDSnap
          </h1>
        </div>

        {/* Sign-In Card: only the sign-in fields and submit button */}
        <div className="w-full overflow-hidden rounded-3xl border-3 border-[#0f2942] bg-white/95 shadow-[0_12px_0_#0f2942]">
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-6 sm:p-8">
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-[#0f2942]">Username</span>
              <div className="relative">
                <User
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#0891b2]"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter username"
                  className="w-full rounded-xl border-2 border-[#bae6fd] bg-[#f0f9ff] py-2.5 pl-9 pr-3 text-sm font-bold text-[#0f2942] outline-none transition-colors focus:border-[#0891b2]"
                />
              </div>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-[#0f2942]">Password</span>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#0891b2]"
                  aria-hidden="true"
                />
                <input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full rounded-xl border-2 border-[#bae6fd] bg-[#f0f9ff] py-2.5 pl-9 pr-3 text-sm font-bold text-[#0f2942] outline-none transition-colors focus:border-[#0891b2]"
                />
              </div>
            </label>

            {error && (
              <div
                role="alert"
                className="rounded-xl border-2 border-[#e11d48] bg-[#fff1f2] px-3.5 py-2.5 text-xs font-bold text-[#be123c]"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-[#0f2942] sponge-btn-yellow px-5 py-3 font-sponge text-xl text-[#0f2942] shadow-[0_4px_0_#0f2942] transition-all active:translate-y-0.5 disabled:opacity-50 cursor-pointer"
            >
              <LogIn className="h-5 w-5" aria-hidden="true" />
              <span>{submitting ? 'Signing in...' : 'Sign In'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
