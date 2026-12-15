import { sanitizeRichHtml } from "@/app/_lib/product-html";
import { addHeadingAnchors } from "@/app/_lib/toc";
import type { LocalizedTextContent } from "@/app/_lib/blocks";

// anchorIds — id dla kolejnych H2 (z buildPageToc strony). Wstrzykiwane PO
// sanityzacji: sanitizer celowo nie przepuszcza atrybutu `id` z treści admina.
export default function TextBlock({
  content,
  anchorIds,
}: {
  content: LocalizedTextContent;
  anchorIds?: readonly (string | null)[];
}) {
  if (!content.body) return null;
  const html = addHeadingAnchors(sanitizeRichHtml(content.body), anchorIds ?? []);
  return (
    <section className="max-w-3xl mx-auto px-6 py-16">
      <div
        className="rich-text text-[var(--fg)]"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </section>
  );
}
