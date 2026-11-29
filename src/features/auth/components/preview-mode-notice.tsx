import { NoticeBanner } from '@/components/ui';

import { useAuth } from '../context/auth-provider';

/** Shown on auth screens while sign-in is the temporary development preview. */
export function PreviewModeNotice({ message }: { message: string }) {
  const { mode } = useAuth();
  if (mode !== 'development-preview') return null;
  return <NoticeBanner tone="warning" title="Development preview" message={message} />;
}
