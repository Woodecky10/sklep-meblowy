import type { Metadata } from "next";
import { Fragment } from "react";
import { notFound, permanentRedirect } from "next/navigation";
import { getLocale } from "@/app/_lib/i18n-server";
import { localizePath } from "@/app/_lib/i18n";
import { alternatesFor } from "@/app/_lib/sitemap-i18n";
import { baseOpenGraph } from "@/app/_lib/seo-og";
import {
  PAGE_SLUG_RE,
  localizePageMeta,
  pageHasDe,
  canViewPage,
} from "@/app/_lib/pages";
import { getPageBySlug } from "@/app/_lib/pages-server";
import { legacyFabricSlug } from "@/app/_lib/legacy-urls";
import { getFabricBySlug } from "@/app/_lib/fabrics";
import { getPageBlocks } from "@/app/_lib/blocks-server";
import {
  localizeBlock,
  isSystemBlockType,
  type LocalizedContentBlock,
} from "@/app/_lib/blocks";
import { buildPageToc } from "@/app/_lib/toc";
import { getIsAdmin } from "@/app/_lib/admin";
import ContentBlock from "@/app/_components/blocks/ContentBlock";

// Pierwszy top-level dynamiczny segment: statyczne trasy (sklep, koszyk,
// (legal) itd.) mają pierwszeństwo — tu trafiają tylko nieznane slugi.
// /de/<slug> działa automatycznie (proxy stripLocale jest prefiksowe).

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  if (!PAGE_SLUG_RE.test(slug)) return {};
  const [page, locale] = await Promise.all([getPageBySlug(slug), getLocale()]);
  if (!page) return {};
  // Szkic: metadata (tytuł/opis) tylko dla admina — anonim dostaje pusty
  // head, zanim strona zrobi notFound() (bez wycieku treści do źródła 404).
  if (!page.published && !(await getIsAdmin())) return {};
  const meta = localizePageMeta(page, locale);
  const plPath = `/${page.slug}`;
  return {
    title: meta.title,
    description: meta.seoDescription ?? undefined,
    // Szkic nigdy nie trafia do indeksu (podgląd admina renderuje się z 200).
    ...(page.published ? {} : { robots: { index: false, follow: false } }),
    alternates: {
      canonical: localizePath(plPath, locale),
      languages: alternatesFor(plPath, { hasDe: pageHasDe(page) }).languages,
    },
    // Pełny blok OG (z obrazkiem) — patrz seo-og.ts.
    openGraph: baseOpenGraph(locale),
  };
}

export default async function PodstronaPage({ params }: Props) {
  const { slug } = await params;
  if (!PAGE_SLUG_RE.test(slug)) notFound();
  const [page, locale] = await Promise.all([getPageBySlug(slug), getLocale()]);
  if (!page) {
    // Stary płaski adres tkaniny (/tkanina-woolly, wciąż w indeksie Google) →
    // 308 na /tkaniny/woolly. Tylko gdy tkanina faktycznie istnieje: inaczej
    // uczciwy 404, a nie przekierowanie kończące się błędem.
    const fabric = legacyFabricSlug(slug);
    if (fabric && (await getFabricBySlug(fabric))) {
      permanentRedirect(localizePath(`/tkaniny/${fabric}`, locale));
    }
    notFound();
  }
  const isDraftPreview = !page.published;
  // Short-circuit: auth sprawdzamy tylko dla szkiców (opublikowane bez kosztu).
  if (isDraftPreview && !canViewPage(page.published, await getIsAdmin())) {
    notFound();
  }

  const blocks = (await getPageBlocks(page.id))
    .map((b) => localizeBlock(b, locale))
    .filter(
      (b): b is LocalizedContentBlock =>
        b !== null && b.visible && !isSystemBlockType(b.type)
    );
  const meta = localizePageMeta(page, locale);
  // Spis treści liczony raz dla całej strony: punkty dla bloku „Spis treści”
  // i id nagłówków H2 dla bloków „Tekst” (te same, deterministyczne).
  const toc = buildPageToc(blocks);

  return (
    <div className="pb-8">
      {isDraftPreview && (
        <div className="max-w-7xl mx-auto px-6 pt-6">
          <p className="inline-flex px-4 py-2 rounded-full text-xs font-sans uppercase tracking-widest bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
            Szkic — widoczny tylko dla administratora
          </p>
        </div>
      )}
      <header className="max-w-7xl mx-auto px-6 pt-16 text-center">
        <h1 className="font-display text-4xl md:text-5xl font-bold text-[var(--fg)]">
          {meta.title}
        </h1>
      </header>
      {blocks.map((b) => (
        <Fragment key={b.id}>
          <ContentBlock block={b} locale={locale} toc={toc} />
        </Fragment>
      ))}
    </div>
  );
}
