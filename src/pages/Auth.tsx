import { useAuthActions } from "@convex-dev/auth/react";
import { useEffect, useState } from "react";
import { useScene } from "../lib/scene";
import { Wordmark } from "../components/Brand";

// Set just before we leave for Google. If the user comes back without a sign-in
// code (cancelled, "Access blocked" for accounts not on the tester list, or an
// error in the callback), Convex Auth lands them here signed out and we explain.
export const PENDING_KEY = "anima.googlePending";
const PENDING_TTL_MS = 15 * 60 * 1000;

/** Called once signed in: the round trip succeeded. */
export function clearGooglePending() {
  try { sessionStorage.removeItem(PENDING_KEY); } catch { /* storage unavailable */ }
}

// Pure read (safe under StrictMode double-invocation); cleared in an effect.
function peekReturnError(): string | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    // A ?code= return is being exchanged by ConvexAuthProvider; not an error yet.
    if (new URLSearchParams(window.location.search).has("code")) return null;
    if (Date.now() - Number(raw) > PENDING_TTL_MS) return null;
    return "Google sign-in didn’t finish. If Google said “Access blocked”, this Google account isn’t on Anima’s tester list yet. Otherwise, try again.";
  } catch {
    return null;
  }
}

export function Auth() {
  const { signIn } = useAuthActions();
  useScene("ambient");
  const [error, setError] = useState<string | null>(peekReturnError);
  const [busy, setBusy] = useState(false);

  // Sign-in anchors the breathing light behind the card instead of the hero.
  useEffect(() => {
    document.documentElement.dataset.view = "auth";
    return () => { delete document.documentElement.dataset.view; };
  }, []);

  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("code")) clearGooglePending();
    // Back button from Google restores this page from bfcache with busy=true.
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      setBusy(false);
      const msg = peekReturnError();
      if (msg) setError(msg);
      clearGooglePending();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  const go = async () => {
    setError(null);
    setBusy(true);
    try {
      sessionStorage.setItem(PENDING_KEY, String(Date.now()));
      await signIn("google", { redirectTo: "/" }); // navigates to accounts.google.com
    } catch {
      sessionStorage.removeItem(PENDING_KEY);
      setBusy(false);
      setError(navigator.onLine ? "Couldn’t reach Google sign-in. Try again in a moment." : "You’re offline. Connect to the internet to sign in.");
    }
  };

  return (
    <main className="auth">
      <div className="auth-card">
        <div className="auth-brand"><Wordmark size={34} /></div>
        <h1 className="auth-title">Welcome</h1>
        <p className="auth-sub">Calories, weight and training. Synced across your devices.</p>
        <button className="gsi-btn" type="button" onClick={go} disabled={busy} aria-busy={busy}>
          <span className="gsi-icon" aria-hidden="true"><GoogleG /></span>
          <span className="gsi-label">{busy ? "Opening Google…" : "Continue with Google"}</span>
        </button>
        {error && <div className="error auth-error" role="alert">{error}</div>}
        <p className="auth-fine">We only use your Google name and email to set up your account. No passwords stored.</p>
      </div>
    </main>
  );
}

/** Official four-colour Google “G” (standard mark, unmodified). */
function GoogleG() {
  return (
    <svg viewBox="0 0 48 48" width="20" height="20">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}
