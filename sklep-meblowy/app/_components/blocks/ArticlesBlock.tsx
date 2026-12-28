import Image from "next/image";
import type { LocalizedArticlesContent } from "@/app/_lib/blocks";
import { localizeHref, type Locale } from "@/app/_lib/i18n";
import { getDictionary } from "@/app/_lib/dictionaries";

export default function ArticlesBlock({
  content,
  locale,
  headingId = null,
}: {
  content: LocalizedArticlesContent;
  locale: Locale;
  headingId?: string | null;
}) {
  const { heading, items } = content;
  if (items.length === 0) return null;
  const t = getDictionary(locale);
  // Bez nagłówka bloku tytuły kafelków są pierwszym poziomem pod <h1> strony.
  const TitleTag = heading ? "h3" : "h2";
  return (
    <section className="max-w-7xl mx-auto px-6 py-24">
      {heading && (
        <div className="text-center mb-16">
          <h2 id={headingId ?? undefined} className="font-display text-4xl font-bold text-[var(--fg)]">
            {heading}
          </h2>
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {items.map((item, i) => (
          <a
            key={i}
            href={localizeHref(item.href, locale)}
            rel={item.href.startsWith("/") ? undefined : "noopener noreferrer"}
            className="flex flex-col bg-[var(--card-bg)] border border-[var(--border)] rounded-2xl overflow-hidden transition-colors hover:border-[var(--color-gold)]"
          >
            <div className="relative aspect-[4/3] bg-[var(--border)]">
              {item.image_url && (
                <Image
                  src={item.image_url}
                  alt=""
                  fill
                  sizes="(min-width: 1280px) 400px, (min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                  className="object-cover"
                />
              )}
            </div>
            <div className="flex flex-col gap-3 p-6 flex-1">
              <TitleTag className="font-display text-xl font-bold text-[var(--fg)]">{item.title}</TitleTag>
              {item.excerpt && (
                <p className="text-[var(--muted)] line-clamp-3 flex-1">{item.excerpt}</p>
              )}
              <span className="text-sm font-semibold text-[var(--color-gold)] mt-auto">
                {item.cta_label ?? t.common.readMore} <span aria-hidden="true">→</span>
              </span>
            </div>
          </a>
        ))}
      </div>
    </section>
  );
}
