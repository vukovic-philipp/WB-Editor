import type { ReactNode } from 'react';
import { useAuth } from './auth';
import { LoginPage } from './LoginPage';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  if (status === 'loading') return <div className="page center muted">Loading…</div>;
  if (status === 'signedOut') return <LoginPage />;
  return <>{children}</>;
}
