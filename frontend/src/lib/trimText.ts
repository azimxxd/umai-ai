/** Trim long OCR text to <= limit on a natural paragraph, line, or sentence boundary. */
export function trimTextToLimit(raw: string, limit: number): string {
  if (raw.length <= limit) return raw;
  const slice = raw.slice(0, limit);

  const paraBreak = slice.lastIndexOf("\n\n");
  if (paraBreak >= Math.floor(limit * 0.65)) {
    return slice.slice(0, paraBreak).trimEnd();
  }

  const lineBreak = slice.lastIndexOf("\n");
  if (lineBreak >= Math.floor(limit * 0.7)) {
    return slice.slice(0, lineBreak).trimEnd();
  }

  const sentenceBoundary = Math.max(
    slice.lastIndexOf(". "),
    slice.lastIndexOf("! "),
    slice.lastIndexOf("? "),
  );
  if (sentenceBoundary >= Math.floor(limit * 0.75)) {
    return slice.slice(0, sentenceBoundary + 1).trimEnd();
  }

  const wordBreak = slice.lastIndexOf(" ");
  if (wordBreak >= Math.floor(limit * 0.85)) {
    return slice.slice(0, wordBreak).trimEnd();
  }

  return slice.trimEnd();
}
