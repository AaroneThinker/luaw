import { QueryClient } from '@tanstack/react-query';

export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // 401s are handled by the API client; don't hammer on other errors.
        retry: 1,
        refetchOnWindowFocus: true,
      },
    },
  });
}
