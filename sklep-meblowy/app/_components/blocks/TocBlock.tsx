import type { LocalizedTocContent } from "@/app/_lib/blocks";
import type { TocItem } from "@/app/_lib/toc";
import type { Locale } from "@/app/_lib/i18n";
import { getDictionary } from "@/app/_lib/dictionaries";

// Spis treści — komponent serwerowy, zero JS po stronie klienta: zwykłe
// linki #kotwica do H2 bloków „Tekst" (id wstrzykuje TextBlock, punkty liczy
// strona przez buildPageToc). Płynne przewijanie i odstęp od sticky headera
// załatwia CSS (globals.css, sekcja „Spis treści"). Brak H2 → nic.
export default function TocBlock({
  blockId,
  content,
  items,
  locale,
}: {
  blockId: string;
  content: LocalizedTocContent;
  items: readonly TocItem[];
  locale: Locale;
}) {
  if (items.length === 0) return null;
  const heading = content.heading ?? getDictionary(locale).common.tocHeading;
  const headingId = `toc-${blockId}`;
  return (
    <section className="max-w-3xl mx-auto px-6 pt-12 pb-4">
      <nav
        aria-labelledby={headingId}
        data-toc
        className="rounded-2xl border border-[var(--border)] bg-[var(--card-bg)] p-6 sm:p-8"
      >
        <h2
          id={headingId}
          className="font-sans text-xs uppercase tracking-[0.3em] text-[var(--color-gold-text)] mb-4"
        >
          {heading}
        </h2>
        <ol className="flex flex-col gap-1 list-none">
          {items.map((item, i) => (
            <li key={item.id}>
              <a
                href={`#${item.id}`}
                className="group flex items-baseline gap-3 py-1.5 text-[var(--fg)] hover:text-[var(--color-gold)] focus-visible:text-[var(--color-gold)] transition-colors"
              >
                <span
                  aria-hidden="true"
                  className="shrink-0 w-6 text-right font-sans text-xs tabular-nums text-[var(--muted)] group-hover:text-[var(--color-gold)]"
                >
                  {i + 1}.
                </span>
                <span className="leading-snug break-words underline-offset-4 group-hover:underline">
                  {item.text}
                </span>
              </a>
            </li>
          ))}
        </ol>
      </nav>
    </section>
  );
}
