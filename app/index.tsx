import { Redirect } from 'expo-router';

import { useAuthStore } from '@/features/auth/session-store';

/** "/" and pockethome:// land here and go to Today or sign-in. */
export default function Index() {
  const signedIn = useAuthStore((state) => state.status === 'signedIn');
  return <Redirect href={signedIn ? '/today' : '/sign-in'} />;
}
