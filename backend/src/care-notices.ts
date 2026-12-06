import type { Db } from './db.js';
import { brandedEmail, sendInBackground, type Mailer } from './email.js';

/**
 * Tells a patient's caregivers, by email, about a change to the patient's
 * medicines: a new medicine, or new times for one. Only caregivers who are
 * connected now AND allowed to see the patient's medicines ("See my
 * medicines and prescriptions") are told; nobody else learns anything.
 *
 * Best effort and in the background: a failed email never stops the
 * patient's change. Without email set up, nothing is sent.
 */
export async function notifyCaregivers(
  db: Db,
  mailer: Mailer,
  patientUserId: string,
  build: (patientFirstName: string) => { subject: string; heading: string; paragraphs: string[] },
): Promise<void> {
  if (!mailer.configured) return;
  const { rows } = await db
    .query<{ email: string; caregiver_name: string; patient_name: string }>(
      `SELECT u.email, l.caregiver_name, l.patient_name
         FROM care_links l JOIN users u ON u.id = l.caregiver_user_id
        WHERE l.patient_user_id = $1 AND l.status = 'active' AND u.status = 'active'
          AND (l.permissions ->> 'viewMedicines')::boolean`,
      [patientUserId],
    )
    .catch(() => ({ rows: [] as { email: string; caregiver_name: string; patient_name: string }[] }));

  for (const row of rows) {
    const first = row.patient_name.split(' ')[0] || row.patient_name;
    const { subject, heading, paragraphs } = build(first);
    const content = brandedEmail({
      heading,
      paragraphs: [`Hello ${row.caregiver_name},`, ...paragraphs],
      footer: `You get this email because ${row.patient_name} shares their medicines with you in Carevia. Carevia does not give medical advice.`,
    });
    sendInBackground(mailer, { to: row.email, subject, ...content }, 'Caregiver notice');
  }
}

/** "8:00 AM and 8:00 PM" from ['08:00', '20:00']. */
export function describeTimes(times: string[]): string {
  const labels = times.map((t) => {
    const [h = 0, m = 0] = t.split(':').map(Number);
    return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  });
  return labels.length <= 1 ? labels.join('') : `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}`;
}
