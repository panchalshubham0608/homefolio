import { Suspense, lazy, useState } from 'react';
import { HouseholdProvider, useHousehold } from './context/HouseholdContext';
import { MarketQuotesProvider } from './context/MarketQuotesContext';
import { useRoute } from './hooks/useRoute';
import { AppShell, type QuickAddAction } from './components/layout/AppShell';
import { GlobalSearchModal } from './components/layout/GlobalSearchModal';
import { ShareHouseholdModal } from './components/sharing/ShareHouseholdModal';
import { Button } from './components/ui/Button';
import {
  AppLoadingScreen,
  PageLoadingSkeleton,
} from './components/ui/LoadingScreen';
import { NoticeBanner } from './components/ui/NoticeBanner';
import { SignInScreen } from './features/auth/SignInScreen';
import { DashboardView } from './features/dashboard/DashboardView';
import { UploadDocumentModal } from './features/documents/UploadDocumentModal';
import { PolicyFormDrawer } from './features/insurance/PolicyFormDrawer';
import { InvestmentFormDrawer } from './features/investments/InvestmentFormDrawer';
import { StockFormDrawer } from './features/investments/StockFormDrawer';
import { LoanFormDrawer } from './features/loans/LoanFormDrawer';
import { TaskFormModal } from './features/tasks/TaskFormModal';

const OnboardingWizard = lazy(() =>
  import('./features/auth/OnboardingWizard').then((m) => ({ default: m.OnboardingWizard }))
);
const VaultGateScreen = lazy(() =>
  import('./features/auth/VaultGateScreen').then((m) => ({ default: m.VaultGateScreen }))
);
const LoansView = lazy(() =>
  import('./features/loans/LoansView').then((m) => ({ default: m.LoansView }))
);
const InsuranceView = lazy(() =>
  import('./features/insurance/InsuranceView').then((m) => ({ default: m.InsuranceView }))
);
const InvestmentsView = lazy(() =>
  import('./features/investments/InvestmentsView').then((m) => ({
    default: m.InvestmentsView,
  }))
);
const TasksView = lazy(() =>
  import('./features/tasks/TasksView').then((m) => ({
    default: m.TasksView,
  }))
);
const DocumentsView = lazy(() =>
  import('./features/documents/DocumentsView').then((m) => ({ default: m.DocumentsView }))
);
const EmergencyView = lazy(() =>
  import('./features/emergency/EmergencyView').then((m) => ({ default: m.EmergencyView }))
);
const SettingsView = lazy(() =>
  import('./features/settings/SettingsView').then((m) => ({ default: m.SettingsView }))
);

function HomefolioRouter() {
  const { authMode, authChecking, authUser, vaultStatus, syncError, clearSyncError } =
    useHousehold();
  const { route, navigate } = useRoute();

  const [searchOpen, setSearchOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [quickAdd, setQuickAdd] = useState<QuickAddAction | null>(null);

  if (authChecking) {
    return <AppLoadingScreen message="Opening your family workspace…" />;
  }

  if (authMode === 'signed_out') {
    return <SignInScreen />;
  }

  if (authMode === 'onboarding') {
    return (
      <Suspense fallback={<AppLoadingScreen message="Preparing setup…" />}>
        <OnboardingWizard key={authUser?.uid ?? 'setup'} />
      </Suspense>
    );
  }

  if (vaultStatus === 'loading') {
    return <AppLoadingScreen message="Checking household vault…" />;
  }

  if (vaultStatus === 'needs_setup' || vaultStatus === 'locked') {
    return (
      <Suspense fallback={<AppLoadingScreen message="Checking household vault…" />}>
        <VaultGateScreen />
      </Suspense>
    );
  }

  return (
    <>
      <AppShell
        route={route}
        onNavigate={navigate}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenShare={() => setShareOpen(true)}
        onQuickAdd={(action) => setQuickAdd(action)}
      >
        {syncError ? (
          <NoticeBanner
            tone="warn"
            title="Sync issue"
            action={
              <Button variant="ghost" size="sm" onClick={clearSyncError}>
                Dismiss
              </Button>
            }
          >
            {syncError}
          </NoticeBanner>
        ) : null}

        <Suspense fallback={<PageLoadingSkeleton />}>
          {route.page === 'overview' ? (
            <DashboardView
              onNavigate={navigate}
              onOpenShare={() => setShareOpen(true)}
              onQuickAdd={(action) => setQuickAdd(action)}
            />
          ) : null}

          {route.page === 'loans' ? (
            <LoansView selectedId={route.id} onNavigate={navigate} />
          ) : null}

          {route.page === 'insurance' ? (
            <InsuranceView selectedId={route.id} onNavigate={navigate} />
          ) : null}

          {route.page === 'investments' ? (
            <InvestmentsView selectedId={route.id} onNavigate={navigate} />
          ) : null}

          {route.page === 'tasks' ? (
            <TasksView selectedId={route.id} onNavigate={navigate} />
          ) : null}

          {route.page === 'documents' ? (
            <DocumentsView
              onNavigate={navigate}
              onOpenShare={() => setShareOpen(true)}
            />
          ) : null}

          {route.page === 'emergency' ? (
            <EmergencyView onNavigate={navigate} />
          ) : null}

          {route.page === 'settings' ? (
            <SettingsView
              activeTab={route.tab}
              onNavigate={navigate}
              onOpenShare={() => setShareOpen(true)}
            />
          ) : null}
        </Suspense>
      </AppShell>

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={navigate}
      />

      <ShareHouseholdModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
      />

      {quickAdd === 'loan' ? (
        <LoanFormDrawer
          open
          onClose={() => setQuickAdd(null)}
          onSaved={(id) => navigate({ page: 'loans', id })}
        />
      ) : null}

      {quickAdd === 'policy' ? (
        <PolicyFormDrawer
          open
          onClose={() => setQuickAdd(null)}
          onSaved={(id) => navigate({ page: 'insurance', id })}
        />
      ) : null}

      {quickAdd === 'stock' ? (
        <StockFormDrawer
          open
          onClose={() => setQuickAdd(null)}
          onSaved={(id) => navigate({ page: 'investments', id })}
        />
      ) : null}

      {quickAdd === 'investment' ? (
        <InvestmentFormDrawer
          open
          onClose={() => setQuickAdd(null)}
          onSaved={(id) => navigate({ page: 'investments', id })}
          onSwitchToStock={() => setQuickAdd('stock')}
        />
      ) : null}

      {quickAdd === 'document' ? (
        <UploadDocumentModal
          open
          onClose={() => {
            setQuickAdd(null);
            navigate({ page: 'documents' });
          }}
        />
      ) : null}

      {quickAdd === 'reminder' ? (
        <TaskFormModal
          open
          onClose={() => setQuickAdd(null)}
          onSaved={(id) => navigate({ page: 'tasks', id })}
        />
      ) : null}
    </>
  );
}

export default function App() {
  return (
    <HouseholdProvider>
      <MarketQuotesProvider>
        <HomefolioRouter />
      </MarketQuotesProvider>
    </HouseholdProvider>
  );
}
