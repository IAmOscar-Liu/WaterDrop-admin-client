import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "./api";
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: (count, error) =>
        error instanceof ApiError &&
        [400, 401, 403, 404, 409].includes(error.status)
          ? false
          : count < 1,
    },
    mutations: { retry: false },
  },
});
