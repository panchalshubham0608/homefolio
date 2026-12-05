import { Landmark, Shield, TrendingUp } from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import './SignInScreen.css';

export function SignInScreen() {
  const { signInWithGoogle, authBusy, authError } = useHousehold();

  return (
    <div className="landing-page">
      <header className="landing-header">
        <div className="landing-brand">
          <img src={`${import.meta.env.BASE_URL}icons/icon.svg`} alt="" />
          <span>Homefolio</span>
        </div>
      </header>

      <main className="landing-main">
        <section className="landing-hero" aria-label="Welcome to Homefolio">
          <span className="landing-eyebrow">
            <span className="landing-eyebrow-dot" aria-hidden="true" />
            Private family finance
          </span>

          <h1 className="landing-title">
            Your household finances,{' '}
            <span className="landing-title-accent">in one calm place.</span>
          </h1>

          <p className="landing-subtitle">
            Keep loans, insurance policies, and investments organised — and easy
            to share with your family whenever it matters.
          </p>

          <div className="landing-actions">
            <button
              type="button"
              className="landing-google-cta"
              onClick={() => void signInWithGoogle()}
              disabled={authBusy}
            >
              {authBusy ? (
                <>
                  <span className="landing-spinner" aria-hidden="true" />
                  Signing in with Google…
                </>
              ) : (
                <>
                  <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.5 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.56-5.17 3.56-8.65Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.27v3.1A12 12 0 0 0 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.29v-3.1H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.39l4.01-3.1Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.61l4.01 3.1C6.23 6.87 8.88 4.76 12 4.76Z"
                    />
                  </svg>
                  Sign in with Google
                </>
              )}
            </button>

            {authError ? (
              <div className="landing-error" role="alert">
                {authError}
              </div>
            ) : null}
          </div>

          <div className="landing-pillars" aria-label="Included modules">
            <span className="landing-pillar">
              <Landmark size={14} aria-hidden="true" /> Loans &amp; EMIs
            </span>
            <span className="landing-pillar">
              <Shield size={14} aria-hidden="true" /> Insurance
            </span>
            <span className="landing-pillar">
              <TrendingUp size={14} aria-hidden="true" /> Investments
            </span>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        Manual record-keeping · Private household sharing
      </footer>
    </div>
  );
}
