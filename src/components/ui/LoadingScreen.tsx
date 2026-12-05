import './LoadingScreen.css';

interface AppLoadingScreenProps {
  message?: string;
}

/**
 * Full-viewport Crisp Paper Bento launch screen shown while checking
 * authentication, loading lazy auth/vault screens, or verifying vault metadata.
 */
export function AppLoadingScreen({
  message = 'Opening your family workspace…',
}: AppLoadingScreenProps) {
  return (
    <div className="app-splash" role="status" aria-live="polite">
      <div className="app-splash-inner">
        <div className="app-splash-emblem-wrap" aria-hidden="true">
          <span className="app-splash-ring" />
          <div className="app-splash-emblem">
            <img
              src={`${import.meta.env.BASE_URL}icons/icon.svg`}
              alt=""
              width={40}
              height={40}
            />
          </div>
        </div>

        <div className="app-splash-brand">Homefolio</div>
        <p className="app-splash-status">{message}</p>

        <div className="app-splash-bar" aria-hidden="true">
          <span className="app-splash-bar-fill" />
        </div>
      </div>
    </div>
  );
}

/**
 * In-shell Crisp Paper Bento skeleton shown briefly when lazy-loading a section tab.
 */
export function PageLoadingSkeleton() {
  return (
    <div className="page-skeleton stack-lg" role="status" aria-label="Loading section">
      <div className="page-skeleton-card is-hero" aria-hidden="true">
        <span className="page-skeleton-line is-sm" />
        <span className="page-skeleton-line is-lg" />
        <span className="page-skeleton-line is-md" />
      </div>
      <div className="page-skeleton-grid" aria-hidden="true">
        <div className="page-skeleton-card">
          <span className="page-skeleton-line is-md" />
          <span className="page-skeleton-line is-sm" />
        </div>
        <div className="page-skeleton-card">
          <span className="page-skeleton-line is-md" />
          <span className="page-skeleton-line is-sm" />
        </div>
      </div>
    </div>
  );
}
