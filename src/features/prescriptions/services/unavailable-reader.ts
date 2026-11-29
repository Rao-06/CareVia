import type { PrescriptionReader } from '../types';

/**
 * Used until the Carevia backend exists. Automatic reading needs an AI
 * service whose key must stay on the server, so the app honestly reports that
 * it is not available yet instead of pretending to read the photo.
 */
export const unavailablePrescriptionReader: PrescriptionReader = {
  available: false,
  async read() {
    return {
      status: 'unavailable',
      message:
        'Automatic reading will be available once Carevia’s secure server is connected. For now, you can add the medicines yourself while looking at the photo.',
    };
  },
};
