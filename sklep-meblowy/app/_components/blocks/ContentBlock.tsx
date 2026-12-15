import BannerBlock from "./BannerBlock";
import GalleryBlock from "./GalleryBlock";
import ProductsBlock from "./ProductsBlock";
import FaqBlock from "./FaqBlock";
import ReviewsBlock from "./ReviewsBlock";
import TextBlock from "./TextBlock";
import TocBlock from "./TocBlock";
import type { LocalizedContentBlock } from "@/app/_lib/blocks";
import type { PageToc } from "@/app/_lib/toc";
import type { Locale } from "@/app/_lib/i18n";

// Blok treściowy → komponent. Typy systemowe renderuje page.tsx we własnych
// case'ach (mają dane strony: slajdy, kafelki, kolekcje).
//
// toc — spis treści CAŁEJ strony (buildPageToc), liczony raz przez stronę:
// TextBlock bierze z niego id swoich H2, TocBlock listę punktów. Brak → bez
// kotwic i pusty spis (blok „Spis treści" się nie renderuje).
export default function ContentBlock({
  block,
  locale,
  toc,
}: {
  block: LocalizedContentBlock;
  locale: Locale;
  toc?: PageToc;
}) {
  switch (block.type) {
    case "banner":
      return <BannerBlock content={block.content} />;
    case "gallery":
      return <GalleryBlock content={block.content} />;
    case "products":
      return <ProductsBlock content={block.content} locale={locale} />;
    case "faq":
      return <FaqBlock content={block.content} />;
    case "reviews":
      return <ReviewsBlock content={block.content} />;
    case "text":
      return <TextBlock content={block.content} anchorIds={toc?.anchors.get(block.id)} />;
    case "toc":
      return (
        <TocBlock
          blockId={block.id}
          content={block.content}
          items={toc?.items ?? []}
          locale={locale}
        />
      );
  }
}
