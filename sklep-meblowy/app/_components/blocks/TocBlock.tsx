import type { TocHeading } from "@/app/_lib/page-toc";

export default function TocBlock({
  heading,
  entries,
}: {
  heading: string | null;
  entries: readonly TocHeading[];
}) {
  if (entries.length === 0) return null;
  return (
    <section className="article-flow max-w-5xl mx-auto px-6 py-10">
      <nav
        aria-label={heading ?? "Spis treści"}
        className="my-4 rounded-2xl border border-[var(--border)] px-6 py-5"
      >
        {heading && (
          <p className="font-display text-xl font-bold text-[var(--fg)] mb-3">{heading}</p>
        )}
        <ul className="space-y-1.5">
          {entries.map((e) => (
            <li key={e.key} className={e.level === 3 ? "pl-5" : ""}>
              <a
                href={`#${e.anchor}`}
                className="block py-1 text-[var(--muted)] hover:text-[var(--color-gold)] transition-colors"
              >
                {e.text}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </section>
  );
}
