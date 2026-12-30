import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { ChevronDown, ChevronUp, Volume2, VolumeX } from 'lucide-react';
import { auth, googleProvider } from './firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { BananaCanvas, type BananaCanvasHandle, type CameraPreset } from './scene/BananaCanvas';
import {
  claimGlobalBananaClick,
  subscribeGlobalCounter,
  subscribeUserClickRecord,
} from './services/bananaService';
import { playClaimChime, playPokeTap } from './utils/audio';
import { formatCountdown, formatCurrency, getCooldownStatus } from './utils/bananaRules';

interface FeedbackBanner {
  id: number;
  text: string;
  tone: 'success' | 'info' | 'error';
}

function GlobalBananaApp() {
  const canvasRef = useRef<BananaCanvasHandle | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  const [globalCount, setGlobalCount] = useState<number>(0);
  const [counterLoaded, setCounterLoaded] = useState(false);
  const [counterError, setCounterError] = useState<string | null>(null);

  const [lastClickAtMs, setLastClickAtMs] = useState<number | null>(null);
  const [totalUserClicks, setTotalUserClicks] = useState<number>(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [submitting, setSubmitting] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [muted, setMuted] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [activePreset, setActivePreset] = useState<CameraPreset>('front');
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);

  const showFeedback = useCallback((text: string, tone: FeedbackBanner['tone']) => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    setFeedback({ id: Date.now(), text, tone });
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
      feedbackTimerRef.current = null;
    }, 3600);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  // Auth readiness listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setLastClickAtMs(null);
        setTotalUserClicks(0);
      }
    });
    return unsubscribe;
  }, []);

  // Live global banana counter (public non-PII doc)
  useEffect(() => {
    const unsubscribe = subscribeGlobalCounter(
      (state) => {
        setGlobalCount(state.count);
        setCounterLoaded(true);
        setCounterError(null);
      },
      (err) => {
        setCounterLoaded(true);
        setCounterError(
          err.message.includes('Quota exceeded')
            ? 'Daily database quota reached. Try again tomorrow.'
            : 'Unable to sync global count right now.',
        );
      },
    );
    return unsubscribe;
  }, []);

  // Live per-user cooldown state (owner-only doc)
  useEffect(() => {
    if (!authReady || !user) return;
    const unsubscribe = subscribeUserClickRecord(
      user.uid,
      (state) => {
        setLastClickAtMs(state.lastClickAtMs);
        setTotalUserClicks(state.totalUserClicks);
      },
      () => {
        showFeedback('Could not load your 24-hour timer.', 'error');
      },
    );
    return unsubscribe;
  }, [authReady, user, showFeedback]);

  const cooldown = getCooldownStatus(lastClickAtMs, nowMs);

  // Tick timer once per second only while user is actively cooling down
  useEffect(() => {
    if (!user || cooldown.canClick) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [user, cooldown.canClick]);

  // Keyboard shortcut 'H' to hide/show bottom dock
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSignIn = useCallback(async () => {
    if (signingIn) return;
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
      showFeedback('Signed in. Click the banana to add +$1 globally.', 'info');
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        showFeedback('Sign-in did not complete. Please try again.', 'error');
      }
    } finally {
      setSigningIn(false);
    }
  }, [signingIn, showFeedback]);

  const handleSignOut = useCallback(async () => {
    try {
      await signOut(auth);
      showFeedback('Signed out.', 'info');
    } catch {
      showFeedback('Could not sign out right now.', 'error');
    }
  }, [showFeedback]);

  const handleBananaClick = useCallback(async () => {
    if (submitting) return;

    if (!user) {
      canvasRef.current?.triggerPulse(false);
      playPokeTap(muted);
      showFeedback('Sign in with Google to add +$1 to the global count.', 'info');
      return;
    }

    const currentStatus = getCooldownStatus(lastClickAtMs, Date.now());
    if (!currentStatus.canClick) {
      canvasRef.current?.triggerPulse(false);
      playPokeTap(muted);
      showFeedback(`Next +$1 click unlocks in ${formatCountdown(currentStatus.remainingMs)}.`, 'info');
      return;
    }

    setSubmitting(true);
    try {
      const result = await claimGlobalBananaClick();
      setGlobalCount(result.newCount);
      setTotalUserClicks(result.newUserClicks);
      setNowMs(Date.now());
      canvasRef.current?.triggerPulse(true);
      playClaimChime(muted);
      showFeedback(`+$1 added globally. Come back in 24 hours.`, 'success');
    } catch (error) {
      canvasRef.current?.triggerPulse(false);
      playPokeTap(muted);
      const message = error instanceof Error ? error.message : String(error);
      if (message === 'COOLDOWN_ACTIVE' || message.includes('permission-denied')) {
        showFeedback('You already clicked in the last 24 hours.', 'info');
      } else if (message.includes('Quota exceeded')) {
        showFeedback('Daily database quota reached. Try again tomorrow.', 'error');
      } else {
        showFeedback('Could not record your click. Please try again.', 'error');
      }
    } finally {
      setSubmitting(false);
    }
  }, [submitting, user, lastClickAtMs, muted, showFeedback]);

  const handleCameraPreset = useCallback((preset: CameraPreset) => {
    setActivePreset(preset);
    canvasRef.current?.setCameraPreset(preset);
  }, []);

  const canClaimNow = Boolean(user) && cooldown.canClick && !submitting;
  const countdownText = formatCountdown(cooldown.remainingMs);
  const firstName = user?.displayName ? user.displayName.split(' ')[0] : 'Account';

  // Expose lightweight state on document body for verification & accessibility
  const uiState = !authReady
    ? 'loading'
    : !user
      ? 'signed-out'
      : cooldown.canClick
        ? 'ready'
        : 'cooldown';

  useEffect(() => {
    document.body.dataset.state = uiState;
    document.body.dataset.globalCount = String(globalCount);
  }, [uiState, globalCount]);

  return (
    <main className="relative h-full w-full overflow-hidden bg-[#f4efe4] text-[#262018]">
      {/* Full-viewport interactive 3D banana stage */}
      <div className="absolute inset-0">
        <BananaCanvas
          ref={canvasRef}
          onBananaClick={() => void handleBananaClick()}
          canClick={canClaimNow}
        />
      </div>

      {/* Minimal top header (wordmark + account action) */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-4 px-5 pt-5 sm:px-8 sm:pt-6">
        <div className="pointer-events-auto">
          <h1 className="font-display text-xl font-semibold tracking-tight text-[#262018] whitespace-nowrap sm:text-2xl">
            Global Banana
          </h1>
          <p className="mt-0.5 text-xs text-[#6e6150] whitespace-nowrap">
            +$1 globally · Once every 24 hours
          </p>
        </div>

        <div className="pointer-events-auto flex items-center gap-3">
          {user ? (
            <>
              <span className="hidden text-xs font-medium text-[#5c5142] whitespace-nowrap sm:inline">
                {firstName}
                {totalUserClicks > 0 ? ` · ${totalUserClicks} clicked` : ''}
              </span>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="min-h-[40px] rounded-full border border-[#d6ccb9] bg-[#faf6ee]/95 px-4 py-2 text-xs font-medium text-[#262018] transition-colors hover:bg-[#eee6d8] whitespace-nowrap shrink-0"
              >
                Sign out
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void handleSignIn()}
              disabled={signingIn}
              className="min-h-[40px] rounded-full bg-[#262018] px-4 py-2 text-xs font-medium text-[#f7f3ea] transition-colors hover:bg-[#3f3528] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {signingIn ? 'Signing in…' : 'Sign in'}
            </button>
          )}
        </div>
      </header>

      {/* Monumental top-center global dollar counter */}
      <section
        aria-label="Global banana count"
        className="pointer-events-none fixed inset-x-0 top-[76px] z-10 flex flex-col items-center px-4 text-center sm:top-6"
      >
        <p className="text-xs font-medium text-[#6e6150]">Global banana count</p>
        <div
          data-testid="global-banana-count"
          className="font-display text-[2.75rem] leading-tight font-semibold tracking-tight text-[#262018] tabular-nums sm:text-6xl"
        >
          {counterLoaded ? formatCurrency(globalCount) : '—'}
        </div>
        {counterError && (
          <p role="alert" className="mt-1 text-xs font-medium text-[#9f2b1c]">
            {counterError}
          </p>
        )}
      </section>

      {/* Bottom-center collapsible control dock (no side panels occluding the banana) */}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-20 flex flex-col items-center px-3 sm:bottom-5">
        {feedback && (
          <div
            role="status"
            aria-live="polite"
            className={`mb-2.5 rounded-full border px-4 py-1.5 text-xs font-medium shadow-sm ${
              feedback.tone === 'success'
                ? 'border-[#8fa354] bg-[#eef4df]/95 text-[#2d3b14]'
                : feedback.tone === 'error'
                  ? 'border-[#d49a90] bg-[#fbeae7]/95 text-[#7a2014]'
                  : 'border-[#d8cebb] bg-[#faf6ee]/95 text-[#3a3125]'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <button
          type="button"
          onClick={() => setDockCollapsed((prev) => !prev)}
          aria-expanded={!dockCollapsed}
          aria-label={dockCollapsed ? 'Show controls' : 'Hide controls'}
          className="pointer-events-auto mb-1.5 flex min-h-[30px] items-center gap-1 rounded-full border border-[#d6ccb9] bg-[#faf6ee]/95 px-3 py-1 text-[11px] font-medium text-[#5c5142] shadow-sm transition-colors hover:bg-[#eee6d8] whitespace-nowrap"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Show controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Hide controls</span>
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto flex w-full max-w-[94vw] flex-wrap items-center justify-center gap-2.5 rounded-2xl border border-[#d6ccb9] bg-[#faf6ee]/95 p-2 shadow-md sm:w-fit sm:flex-nowrap sm:rounded-full sm:px-2.5 sm:py-2">
            {/* Primary 24h global click button */}
            <div className="flex w-full items-center gap-2 sm:w-auto sm:flex-1">
              {!user ? (
                <button
                  type="button"
                  onClick={() => void handleSignIn()}
                  disabled={signingIn}
                  className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#d4a428] px-5 py-2.5 text-sm font-semibold text-[#231b0e] transition-colors hover:bg-[#e1b336] disabled:opacity-60 whitespace-nowrap sm:w-auto sm:rounded-full"
                >
                  {signingIn ? 'Signing in…' : 'Sign in to click (+$1)'}
                </button>
              ) : cooldown.canClick ? (
                <button
                  type="button"
                  onClick={() => void handleBananaClick()}
                  disabled={submitting}
                  className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#d4a428] px-6 py-2.5 text-sm font-semibold text-[#231b0e] transition-colors hover:bg-[#e1b336] disabled:opacity-60 whitespace-nowrap sm:w-auto sm:rounded-full"
                >
                  {submitting ? 'Adding $1…' : 'Click banana (+$1)'}
                </button>
              ) : (
                <div className="relative flex min-h-[44px] w-full flex-col justify-center overflow-hidden rounded-xl border border-[#dfd5c3] bg-[#efe9dc] px-4 py-1.5 sm:w-auto sm:min-w-[218px] sm:rounded-full">
                  <div
                    className="pointer-events-none absolute inset-y-0 left-0 bg-[#e6c35a]/45 transition-transform duration-500"
                    style={{
                      width: '100%',
                      transform: `scaleX(${cooldown.progress})`,
                      transformOrigin: 'left center',
                    }}
                    aria-hidden="true"
                  />
                  <span className="relative text-[11px] font-medium text-[#6a5d4b] leading-none">
                    Next +$1 click in
                  </span>
                  <span
                    data-testid="cooldown-countdown"
                    className="relative mt-0.5 font-mono text-sm font-medium text-[#262018] tabular-nums leading-tight"
                  >
                    {countdownText}
                  </span>
                </div>
              )}
            </div>

            {/* Camera view presets & audio toggle */}
            <div className="flex w-full items-center justify-between gap-1.5 sm:w-auto sm:justify-end">
              <div
                role="group"
                aria-label="Camera angle"
                className="flex items-center gap-0.5 rounded-full bg-[#efe8da] p-1"
              >
                {(['front', 'orbit', 'top'] as CameraPreset[]).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleCameraPreset(preset)}
                    aria-pressed={activePreset === preset}
                    className={`min-h-[34px] rounded-full px-3 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                      activePreset === preset
                        ? 'bg-[#faf6ee] text-[#262018] shadow-sm'
                        : 'text-[#665947] hover:text-[#262018]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setMuted((prev) => !prev)}
                aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
                aria-pressed={muted}
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full border border-[#dfd5c3] bg-[#faf6ee] text-[#3d3428] transition-colors hover:bg-[#eee6d8] shrink-0"
              >
                {muted ? (
                  <VolumeX className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <GlobalBananaApp />
    </ErrorBoundary>
  );
}
