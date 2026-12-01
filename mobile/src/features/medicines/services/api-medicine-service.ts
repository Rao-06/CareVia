import { apiRequest } from '@/services/api';

import type { Medicine, MedicineService } from '../types';

/** Medicines stored on the Carevia backend. The server limits every request to the signed-in patient. */
export const apiMedicineService: MedicineService = {
  mode: 'backend',

  list() {
    return apiRequest<Medicine[]>('GET', '/medicines');
  },

  create(_userId, input, origin) {
    return apiRequest<Medicine>('POST', '/medicines', {
      json: { input, origin },
    });
  },

  update(_userId, id, input) {
    return apiRequest<Medicine>('PUT', `/medicines/${encodeURIComponent(id)}`, {
      json: input,
    });
  },

  setStatus(_userId, id, status) {
    return apiRequest<Medicine>('PATCH', `/medicines/${encodeURIComponent(id)}/status`, { json: { status } });
  },

  async remove(_userId, id) {
    await apiRequest<void>('DELETE', `/medicines/${encodeURIComponent(id)}`);
  },
};
