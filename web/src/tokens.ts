/** Read a CSS custom property from tokens.css (for the canvas and the 3D scene). */
export function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}
