import ArticlesBlock from "./ArticlesBlock";
import BannerBlock from "./BannerBlock";
import GalleryBlock from "./GalleryBlock";
import ProductsBlock from "./ProductsBlock";
import FaqBlock from "./FaqBlock";
import ReviewsBlock from "./ReviewsBlock";
import TextBlock from "./TextBlock";
import TocBlock from "./TocBlock";
import { blockAnchors, tocEntries, type TocHeading } from "@/app/_lib/page-toc";
import type { LocalizedContentBlock } from "@/app/_lib/blocks";
import type { Locale } from "@/app/_lib/i18n";

// Blok treściowy → komponent. Typy systemowe renderuje page.tsx we własnych
// case'ach (mają dane strony: slajdy, kafelki, kolekcje).
export default function ContentBlock({
  block,
  locale,
  headings = [],
}: {
  block: LocalizedContentBlock;
  locale: Locale;
  headings?: readonly TocHeading[];
}) {
  const anchors = blockAnchors(headings, block.id);
  switch (block.type) {
    case "banner":
      return (
        <BannerBlock
          content={block.content}
          headingId={anchors.heading}
          bodyHeadingIds={anchors.body}
        />
      );
    case "gallery":
      return <GalleryBlock content={block.content} headingId={anchors.heading} />;
    case "products":
      return (
        <ProductsBlock content={block.content} locale={locale} headingId={anchors.heading} />
      );
    case "faq":
      return <FaqBlock content={block.content} headingId={anchors.heading} />;
    case "reviews":
      return <ReviewsBlock content={block.content} headingId={anchors.heading} />;
    case "articles":
      return <ArticlesBlock content={block.content} locale={locale} headingId={anchors.heading} />;
    case "text":
      return <TextBlock content={block.content} bodyHeadingIds={anchors.body} />;
    case "toc":
      return (
        <TocBlock
          heading={block.content.heading}
          entries={tocEntries(block.content.items, headings)}
        />
      );
  }
}
