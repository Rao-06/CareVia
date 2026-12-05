import { z } from 'zod';

/**
 * Request body validation. The app validates forms too, but the server never
 * trusts the app: every write is checked here before it reaches the database.
 */

const isRealDate = (v: string) => {
  const [y, m, d] = v.split('-').map(Number);
  const date = new Date(Date.UTC(y!, m! - 1, d!));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m! - 1 && date.getUTCDate() === d;
};

export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(isRealDate, 'Not a real date');
export const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const text = (max: number) => z.string().trim().max(max);
/** Optional text: empty strings are stored as null. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((v) => (v ? v : null));

export const email = z.string().trim().toLowerCase().email().max(254);
export const password = z.string().min(8).max(128);
export const timeZone = z.string().max(64).optional();

export const registerBody = z.object({
  fullName: text(80).min(2),
  email,
  phone: text(20),
  password,
  timeZone,
  /** 'caregiver': this account helps someone else with their medicines. */
  accountType: z.enum(['patient', 'caregiver']).default('patient'),
});

export const loginBody = z.object({ email, password: z.string().min(1).max(128), timeZone });

export const MEDICINE_FORMS = ['tablet', 'capsule', 'liquid', 'injection', 'drops', 'inhaler', 'cream', 'patch', 'other'] as const;

export const medicineInput = z.object({
  name: text(100).min(2),
  strength: optionalText(60),
  form: z.enum(MEDICINE_FORMS),
  doseAmount: optionalText(60),
  instructions: optionalText(500),
  reason: optionalText(200),
  prescribedBy: optionalText(100),
  startDate: isoDate.nullable(),
  endDate: isoDate.nullable(),
  notes: optionalText(1000),
});

export const createMedicineBody = z.object({
  input: medicineInput,
  origin: z
    .object({ source: z.enum(['manual', 'prescription']), prescriptionId: z.string().uuid().nullable() })
    .optional(),
});

export const scheduleInput = z
  .object({
    type: z.enum(['fixed', 'as_needed']),
    times: z.array(timeOfDay).max(8),
    frequency: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('daily') }),
      z.object({ kind: z.literal('weekdays'), days: z.array(z.number().int().min(0).max(6)).min(1).max(7) }),
      z.object({ kind: z.literal('interval'), everyDays: z.number().int().min(2).max(30) }),
    ]),
    startDate: isoDate,
    endDate: isoDate.nullable(),
    dueWindowMinutes: z.number().int().min(5).max(720),
  })
  .refine((s) => s.type === 'as_needed' || s.times.length > 0, 'A fixed schedule needs at least one time.')
  .refine((s) => !s.endDate || s.endDate >= s.startDate, 'The end date is before the start date.');

export const doseRecordBody = z.object({
  medicineId: z.string().uuid(),
  scheduleId: z.string().uuid().nullable(),
  medicineName: text(100).min(1),
  strength: optionalText(60),
  doseAmount: optionalText(60),
  scheduledAt: z.string().datetime({ offset: true }),
  action: z.enum(['taken', 'skipped']),
});

export const profileUpdate = z.object({
  fullName: text(80).min(2),
  email,
  phone: text(20),
  dateOfBirth: isoDate.nullable(),
  gender: z.enum(['female', 'male', 'other', 'prefer_not_to_say']).nullable(),
  address: text(300),
  health: z.object({
    bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']).nullable(),
    allergies: text(500),
    notes: text(1000),
  }),
});

const confidence = z.enum(['high', 'low', 'unreadable']);
const field = <T extends z.ZodType>(value: T) => z.object({ value: value.nullable(), confidence });

export const extractionSchema = z.object({
  source: z.enum(['ai', 'sample']),
  extractedAt: z.string().datetime({ offset: true }),
  doctorName: field(text(100)),
  issuedDate: field(text(10)),
  candidates: z
    .array(
      z.object({
        id: text(64).min(1),
        name: field(text(100)),
        strength: field(text(60)),
        form: field(z.enum(MEDICINE_FORMS)),
        doseAmount: field(text(60)),
        instructions: field(text(500)),
        status: z.enum(['pending', 'added', 'skipped']),
        medicineId: z.string().uuid().nullable(),
      }),
    )
    .max(30),
  warnings: z.array(text(300)).max(10),
});

export const prescriptionFields = z.object({
  doctorName: optionalText(100).optional().transform((v) => v ?? null),
  issuedDate: z
    .string()
    .optional()
    .transform((v) => (v ? v : null))
    .pipe(isoDate.nullable()),
  notes: optionalText(1000).optional().transform((v) => v ?? null),
});

export const candidateStatusBody = z.object({
  status: z.enum(['pending', 'added', 'skipped']),
  medicineId: z.string().uuid().nullable(),
});

export const carePermissions = z.object({
  viewMedicines: z.boolean(),
  viewTodayDoses: z.boolean(),
  recordDoses: z.boolean(),
  viewHealthInfo: z.boolean(),
});

export const inviteBody = z.object({
  caregiverName: text(80).min(2),
  caregiverEmail: email,
  relationship: optionalText(40),
  permissions: carePermissions,
});

/** The patient's own labels for a caregiver. The email is fixed: the invitation is bound to it. */
export const careDetailsBody = z.object({
  caregiverName: text(80).min(2),
  relationship: optionalText(40),
});

export const codeBody = z.object({ code: z.string().max(20) });
export const doseActionBody = z.object({ action: z.enum(['taken', 'skipped']) });
export const uuidParam = z.string().uuid();
