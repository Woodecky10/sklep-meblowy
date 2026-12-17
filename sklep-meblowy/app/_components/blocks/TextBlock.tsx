import { sanitizeRichHtml } from "@/app/_lib/product-html";
import { withHeadingIds } from "@/app/_lib/page-toc";
import type { LocalizedTextContent } from "@/app/_lib/blocks";

export default function TextBlock({
  content,
  bodyHeadingIds = {},
}: {
  content: LocalizedTextContent;
  bodyHeadingIds?: Record<number, string>;
}) {
  if (!content.body) return null;
  return (
    <section className="article-flow max-w-5xl mx-auto px-6 py-16">
      <div
        className="rich-text text-[var(--fg)]"
        dangerouslySetInnerHTML={{
          __html: withHeadingIds(sanitizeRichHtml(content.body), bodyHeadingIds),
        }}
      />
    </section>
  );
}
