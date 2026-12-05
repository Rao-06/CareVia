import { useCallback, useState } from 'react';

/**
 * useState that is remembered in this browser (localStorage), for display
 * preferences such as the collapsed sidebar. Never use it for anything
 * sensitive: localStorage is readable by any script on the page.
 */
export function useStoredState<T extends string | number | boolean>(key: string, initial: T) {
  const storageKey = `carevia-admin:${key}`;
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw === null) return initial;
      const parsed: unknown = JSON.parse(raw);
      return typeof parsed === typeof initial ? (parsed as T) : initial;
    } catch {
      return initial;
    }
  });

  const update = useCallback(
    (next: T | ((current: T) => T)) => {
      setValue((current) => {
        const resolved = typeof next === 'function' ? next(current) : next;
        try {
          window.localStorage.setItem(storageKey, JSON.stringify(resolved));
        } catch {
          // Storage full or blocked (private mode): the preference just isn't kept.
        }
        return resolved;
      });
    },
    [storageKey],
  );

  return [value, update] as const;
}
