/**
 * Which of a person's medicines a caregiver's phone has not seen before.
 * `known` is null the first time (nothing is announced then: everything is
 * simply remembered). Returns the new ones and the ids to remember.
 */
export function findNewMedicines<T extends { id: string }>(
  known: string[] | null,
  current: T[],
): { added: T[]; remember: string[] } {
  const remember = current.map((m) => m.id);
  if (known === null) return { added: [], remember };
  const seen = new Set(known);
  return { added: current.filter((m) => !seen.has(m.id)), remember };
}

/** Title and body of the notice, e.g. "Ammi added a new medicine". Names only if the caregiver chose to see them. */
export function newMedicineNotice(personName: string, added: { name: string }[], showNames: boolean) {
  const first = personName.split(' ')[0] || personName;
  const title = added.length === 1 ? `${first} added a new medicine` : `${first} added ${added.length} new medicines`;
  const body = showNames
    ? `${added.map((m) => m.name).join(', ')}. You will be reminded at its times once they are set.`
    : 'Open Carevia to see it. You will be reminded at its times once they are set.';
  return { title, body };
}
