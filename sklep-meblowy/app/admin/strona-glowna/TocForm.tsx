"use client";

// Formularz bloku „Spis treści": tytuł + wybór nagłówków strony (w kolejności
// strony). Nagłówki liczy ten sam moduł co strona publiczna (collectHeadings).

import { useMemo, useState, useTransition } from "react";
import { updateContentBlock } from "./actions";
import { Field, inputCls } from "@/app/admin/_shared";
import { isSystemBlockType, localizeBlock, type LocalizedContentBlock, type PageBlockRow } from "@/app/_lib/blocks";
import { collectHeadings, pruneTocItems } from "@/app/_lib/page-toc";
import { cs, SaveButton, type BlockFormProps } from "./BlockForms";

export function TocForm({
  block,
  onResult,
  siblings,
}: BlockFormProps & { siblings: readonly PageBlockRow[] }) {
  const c = block.content;
  const [heading, setHeading] = useState(cs(c.heading));
  const [headingDe, setHeadingDe] = useState(cs(c.heading_de));
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(Array.isArray(c.items) ? (c.items as unknown[]).filter((x): x is string => typeof x === "string") : [])
  );
  const [saving, startTransition] = useTransition();

  const headings = useMemo(
    () =>
      collectHeadings(
        siblings
          .filter((r) => !isSystemBlockType(r.block_type))
          .map((r) => localizeBlock(r, "pl"))
          .filter((b): b is LocalizedContentBlock => b !== null && b.type !== "toc" && !isSystemBlockType(b.type))
      ),
    [siblings]
  );

  function toggle(key: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      onResult(
        await updateContentBlock(block.id, {
          heading,
          heading_de: headingDe,
          items: pruneTocItems([...selected], headings),
        })
      );
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Tytuł">
          <input value={heading} onChange={(e) => setHeading(e.target.value)} maxLength={200} className={inputCls} />
        </Field>
        <Field label="Tytuł (DE)">
          <input value={headingDe} onChange={(e) => setHeadingDe(e.target.value)} maxLength={200} className={inputCls} />
        </Field>
      </div>

      <Field label="Nagłówki w spisie" composite>
        {headings.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">Na tej stronie nie ma jeszcze nagłówków.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {headings.map((h) => (
              <li key={h.key} className={h.level === 3 ? "pl-6" : undefined}>
                <label className="flex items-start gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selected.has(h.key)}
                    onChange={() => toggle(h.key)}
                    className="mt-0.5"
                  />
                  <span>
                    {h.text}
                    {!h.visible && <span className="text-[var(--muted)]"> (blok ukryty)</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-[var(--muted)]">
          Nowe nagłówki pojawią się tutaj po zapisaniu sekcji, w której je dopisano, i nie wchodzą do spisu same.
          Wyjątek: jeśli w sekcji tekstowej dopiszesz albo usuniesz nagłówek powyżej zaznaczonego, zaznaczenie przesunie
          się na sąsiedni — po takiej zmianie sprawdź tu listę.
        </p>
      </Field>

      <SaveButton saving={saving} />
    </form>
  );
}
