/**
 * Glassmorphism and depth tokens. Shadows use React Native's `boxShadow`
 * style, which works on iOS, Android and web. Kept soft and green-tinted so
 * surfaces float gently over the mint background.
 */
export const glass = {
  /** BlurView intensity (1–100). Moderate so text stays crisp. */
  blurIntensity: 50,
  /** Android divides intensity by this; 4 roughly matches iOS. */
  androidBlurReductionFactor: 4,
  /** Lowest Android API level that blurs efficiently (RenderNode, Android 12). */
  androidMinBlurApi: 31,
} as const;

export const shadows = {
  /** Soft lift for cards. */
  surface: '0px 4px 16px rgba(6, 75, 59, 0.07)',
  /** Floating panels: modals, bottom sheets, the tab bar. */
  floating: '0px 12px 32px rgba(6, 75, 59, 0.16)',
  /** Primary button. */
  button: '0px 4px 12px rgba(6, 75, 59, 0.22)',
} as const;
