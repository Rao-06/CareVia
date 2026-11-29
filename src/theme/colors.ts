/**
 * Carevia colour palette — the single source of truth for every colour in the app.
 *
 * Visual direction (2026 redesign): calm mint and pale-aqua backgrounds,
 * frosted white glass, deep forest green for actions, emerald accents, and
 * restrained status colours.
 *
 * Accessibility notes (many Carevia users are elderly):
 * - Body text colours meet WCAG AA (4.5:1) on the background and on glass.
 * - Secondary grey #71847D is ~3.6:1 on mint (fails AA for text), so
 *   `textSecondary` uses a deeper shade of the same hue; #71847D is kept for
 *   placeholders and decorative icons.
 * - Status colours come in two strengths: text-safe (danger/warning/success)
 *   and bright accents (…Accent) for dots, progress and icons only.
 * - Emerald (#079B70) with white text is only ~3.5:1, so emerald is used for
 *   icons, accents and progress — never as a background behind text.
 * - Never rely on colour alone to communicate meaning (see StatusBadge).
 *
 * Carevia ships a light appearance only (app.json `userInterfaceStyle`),
 * because the glass design is built for light mint backgrounds.
 */

export interface ThemeColors {
  /** Brand colour for primary buttons, links and key highlights (#075943). */
  primary: string;
  /** Pressed state of primary. */
  primaryPressed: string;
  /** Deepest brand green, for headings and the logo. */
  primaryDeep: string;
  /** Bright accent for icons, progress and decoration (not behind text). */
  emerald: string;
  /** Text/icon colour placed on top of `primary`. */
  onPrimary: string;
  /** Soft tint of the brand for icon chips and selected states. */
  primarySoft: string;

  /** Mint background. */
  background: string;
  /** Pale aqua, the second background gradient stop. */
  backgroundAqua: string;

  /** Translucent glass, used when a real blur sits behind it. */
  glassSurface: string;
  /** Denser glass used when blur is unavailable, and for inputs. */
  glassSurfaceStrong: string;
  /** Soft white border around glass. */
  glassBorder: string;
  /** Solid surface (e.g. iOS "Reduce Transparency"). */
  surface: string;
  /** Muted surface for neutral chips. */
  surfaceMuted: string;

  /** Main body text. */
  text: string;
  /** Supporting text (still AA-readable). */
  textSecondary: string;
  /** Placeholder text and decorative icons. */
  textPlaceholder: string;

  /** Hairlines and input borders on glass. */
  border: string;
  /** Border used for focused inputs. */
  borderFocus: string;

  /** Dim layer behind modals. */
  overlay: string;

  danger: string;
  dangerSoft: string;
  warning: string;
  warningSoft: string;
  success: string;
  successSoft: string;
  info: string;
  infoSoft: string;

  /** Bright status accents for dots, progress segments and icons (not for text). */
  successAccent: string;
  warningAccent: string;
  dangerAccent: string;

  /** Disabled controls. */
  disabled: string;
  onDisabled: string;
}

export const colors: ThemeColors = {
  primary: '#075943',
  primaryPressed: '#064B3B',
  primaryDeep: '#064B3B',
  emerald: '#079B70',
  onPrimary: '#FFFFFF',
  primarySoft: 'rgba(7, 155, 112, 0.10)',

  background: '#E8F8F0',
  backgroundAqua: '#DDF4F3',

  glassSurface: 'rgba(255, 255, 255, 0.68)',
  glassSurfaceStrong: 'rgba(255, 255, 255, 0.88)',
  glassBorder: 'rgba(255, 255, 255, 0.85)',
  surface: '#FFFFFF',
  surfaceMuted: '#F1F7F4',

  text: '#173D34',
  // The suggested #71847D is only 3.6:1 on mint; this deeper shade of the same hue reaches 5.2:1 (WCAG AA).
  textSecondary: '#566B64',
  textPlaceholder: '#71847D',

  border: 'rgba(23, 61, 52, 0.12)',
  borderFocus: '#079B70',

  overlay: 'rgba(6, 40, 32, 0.45)',

  // Text-safe status colours (AA on mint, aqua and white) …
  danger: '#B23B3B',
  dangerSoft: '#FBECEC',
  warning: '#9A5F0A',
  warningSoft: '#FCF3E4',
  success: '#1E7550',
  successSoft: '#E4F4EC',
  info: '#1D5FB8',
  infoSoft: '#E9F1FC',
  // … and the brighter brand accents for dots, bars and icons.
  successAccent: '#25865E',
  warningAccent: '#D99A35',
  dangerAccent: '#C94D4D',

  disabled: 'rgba(23, 61, 52, 0.08)',
  onDisabled: '#6B7F78',
};
