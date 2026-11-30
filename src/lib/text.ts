/** C0 and C1 controls, and the Unicode line and paragraph separators: what the API refuses. */
export const isLineBreakOrControl = (code: number): boolean =>
  code <= 0x1f || (code >= 0x7f && code <= 0x9f) || code === 0x2028 || code === 0x2029;

/** One line, as the API requires: line breaks and other control characters become spaces. */
export const oneLine = (text: string): string =>
  Array.from(text, (ch) => (isLineBreakOrControl(ch.codePointAt(0) ?? 0) ? " " : ch))
    .join("")
    .trim();
