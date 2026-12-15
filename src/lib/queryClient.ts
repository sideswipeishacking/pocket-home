import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // The local cache is the source of truth for the UI; the server is refreshed in the
      // background. Offline persistence arrives with the SQLite cache (inventory milestone).
      staleTime: 60_000,
      gcTime: 24 * 60 * 60_000,
      retry: 2,
      networkMode: 'offlineFirst',
    },
    mutations: { networkMode: 'offlineFirst' },
  },
});
