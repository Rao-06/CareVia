import { useCallback, useEffect, useState } from 'react';

import { ApiError, isAbortError } from '@/services/api';

export type ResourceState<T> =
  | { status: 'loading' }
  | { status: 'error'; error: ApiError }
  | { status: 'ready'; data: T };

/**
 * Loads data from the API and tracks loading / error / ready, so every page
 * handles those three states the same way.
 *
 * `load` must be stable between renders (a module-level function, or wrapped
 * in useCallback with its inputs). When it changes (e.g. a new filter), the
 * data is loaded again and the previous request is cancelled, so a slow old
 * answer can never overwrite a newer one. Meanwhile the previous data stays
 * on screen and `refreshing` is true, so pages don't flash back to skeletons.
 */
export function useApiResource<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<ResourceState<T>>({ status: 'loading' });
  const [refreshing, setRefreshing] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setRefreshing(true);
    load(controller.signal)
      .then((data) => setState({ status: 'ready', data }))
      .catch((error: unknown) => {
        if (isAbortError(error)) return;
        const apiError =
          error instanceof ApiError ? error : new ApiError(0, 'unexpected', 'Something went wrong. Please try again.');
        setState({ status: 'error', error: apiError });
      })
      .finally(() => {
        if (!controller.signal.aborted) setRefreshing(false);
      });
    return () => controller.abort();
  }, [load, attempt]);

  /** Load again. `quiet` keeps the current data on screen (e.g. after an edit). */
  const reload = useCallback((quiet = false) => {
    if (!quiet) setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  return { state, reload, refreshing };
}
