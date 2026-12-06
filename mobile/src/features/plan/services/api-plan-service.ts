import { apiRequest, photoFormData } from '@/services/api';

import type { PaymentInfo, PaymentRequest, PlanOverview, PlanService } from '../types';

/**
 * The account's plan and both plans' details, from the Carevia backend
 * (GET /plan), plus paying for Premium: Carevia's accounts (GET /plan/payment)
 * and sending the transaction ID with a receipt screenshot
 * (POST /plan/payment-requests). Only an administrator can change the plan.
 */
export const apiPlanService: PlanService = {
  mode: 'backend',

  async get() {
    return apiRequest<PlanOverview>('GET', '/plan');
  },

  async getPayment() {
    return apiRequest<PaymentInfo>('GET', '/plan/payment');
  },

  async submitPayment(_userId, input) {
    return apiRequest<PaymentRequest>('POST', '/plan/payment-requests', {
      form: photoFormData(input.screenshotUri, {
        method: input.method,
        transactionId: input.transactionId.trim(),
        ...(input.planCode ? { planCode: input.planCode } : {}),
      }),
    });
  },
};
