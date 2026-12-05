import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { careService } from '../services';
import { listPendingSuggestions } from '../services/suggestions';
import type { CareSuggestion } from '../types';

/**
 * Medicines and prescription photos caregivers sent that wait for the
 * patient's decision. Read again whenever the screen comes into view.
 * Empty in preview mode (suggestions need Carevia's server).
 */
export function usePendingSuggestions() {
  const [suggestions, setSuggestions] = useState<CareSuggestion[]>([]);
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(() => {
    if (careService.mode !== 'backend') {
      setLoaded(true);
      return;
    }
    listPendingSuggestions()
      .then(setSuggestions)
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, []);

  useFocusEffect(reload);

  return { suggestions, loaded, reload };
}
