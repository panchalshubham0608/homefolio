import { useCallback, useEffect, useState } from 'react';
import type { AppRoute } from '../types/finance';

const VALID_SETTINGS_TABS = new Set([
  'sharing',
  'contacts',
  'integrations',
  'export',
  'account',
]);

function parseHash(): AppRoute {
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (!raw) return { page: 'overview' };
  const parts = raw.split('/').map((segment) => {
    try {
      return decodeURIComponent(segment);
    } catch {
      return segment;
    }
  });
  const [section, param] = parts;

  switch (section) {
    case 'loans':
      return param ? { page: 'loans', id: param } : { page: 'loans' };
    case 'insurance':
      return param ? { page: 'insurance', id: param } : { page: 'insurance' };
    case 'investments':
      return param ? { page: 'investments', id: param } : { page: 'investments' };
    case 'tasks':
      return param ? { page: 'tasks', id: param } : { page: 'tasks' };
    case 'documents':
      return { page: 'documents' };
    case 'emergency':
      return { page: 'emergency' };
    case 'settings':
      return param && VALID_SETTINGS_TABS.has(param)
        ? {
            page: 'settings',
            tab: param as 'sharing' | 'contacts' | 'integrations' | 'export' | 'account',
          }
        : { page: 'settings' };
    default:
      return { page: 'overview' };
  }
}

function serializeRoute(route: AppRoute): string {
  switch (route.page) {
    case 'overview':
      return '#/overview';
    case 'loans':
      return route.id ? `#/loans/${encodeURIComponent(route.id)}` : '#/loans';
    case 'insurance':
      return route.id ? `#/insurance/${encodeURIComponent(route.id)}` : '#/insurance';
    case 'investments':
      return route.id ? `#/investments/${encodeURIComponent(route.id)}` : '#/investments';
    case 'tasks':
      return route.id ? `#/tasks/${encodeURIComponent(route.id)}` : '#/tasks';
    case 'documents':
      return '#/documents';
    case 'emergency':
      return '#/emergency';
    case 'settings':
      return route.tab ? `#/settings/${encodeURIComponent(route.tab)}` : '#/settings';
  }
}

export function useRoute() {
  const [route, setRoute] = useState<AppRoute>(() => parseHash());

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseHash());
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((next: AppRoute) => {
    setRoute(next);
    const targetHash = serializeRoute(next);
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  return { route, navigate };
}
