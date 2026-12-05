import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { useAuth } from '@/features/auth/context/auth-provider';
import { ApiError } from '@/services/api';

import { planService } from '../services';
import type { PaymentInfo } from '../types';

export type PaymentInfoState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; info: PaymentInfo };

/**
 * Carevia's accounts for paying Premium and the latest payment request's
 * status. Loaded again each time the screen comes into view, so an approval
 * or rejection by Carevia shows up without restarting the app.
 */
export function usePaymentInfo() {
  const userId = useAuth().session?.user.id ?? null;
  const [state, setState] = useState<PaymentInfoState>({ status: 'loading' });

  const load = useCallback(() => {
    if (!userId) return () => undefined;
    let active = true;
    planService
      .getPayment(userId)
      .then((info) => active && setState({ status: 'ready', info }))
      .catch((error: unknown) => {
        if (!active) return;
        setState({
          status: 'error',
          message: error instanceof ApiError ? error.message : 'Payment details could not be loaded. Please check your connection.',
        });
      });
    return () => {
      active = false;
    };
  }, [userId]);

  useFocusEffect(load);

  return { state, reload: load };
}
