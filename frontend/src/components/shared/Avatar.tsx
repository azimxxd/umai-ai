/** Renders a profile avatar. The stored/selected VALUE is always the emoji
 * (server + localStorage schema, see lib/profile.ts AVATARS) — this component
 * only maps known emoji to a prettier SVG for display. Unknown/custom values
 * fall back to the raw emoji glyph so nothing can ever fail to render. */
const MAP: Record<string, string> = {
  "🦊": "fox",
  "🐻": "bear",
  "🐰": "bunny",
  "🦁": "lion",
  "🐼": "panda",
  "🦄": "unicorn",
};

export default function Avatar({
  avatar,
  className = "h-12 w-12",
  alt,
}: {
  avatar: string;
  className?: string;
  alt?: string;
}) {
  const slug = MAP[avatar];

  if (slug) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/avatars/${slug}.svg`}
        className={className}
        alt={alt ?? "Аватар"}
        draggable={false}
      />
    );
  }

  return (
    <span
      role="img"
      aria-label={alt ?? "Аватар"}
      className={`flex items-center justify-center ${className}`}
    >
      {avatar}
    </span>
  );
}
