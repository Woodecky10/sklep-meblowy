"use client";

// Formularz bloku „Kafelki artykułów": lista kafelków (zdjęcie, tytuł, krótki
// opis, link). Walidację i przycinanie robi serwer (validateBlockContent).

import { useRef, useState, useTransition } from "react";
import Image from "next/image";
import { updateContentBlock } from "./actions";
import { useImageUpload } from "@/app/admin/produkty/[id]/useImageUpload";
import { Field, inputCls } from "@/app/admin/_shared";
import type { ActionResult } from "@/app/_lib/types";
import { cs, SaveButton, type BlockFormProps } from "./BlockForms";

type Tile = {
  key: number;
  title: string;
  title_de: string;
  excerpt: string;
  excerpt_de: string;
  image_url: string;
  href: string;
  cta_label: string;
  cta_label_de: string;
};

const MAX_TILES = 20;
let nextKey = 0; // klucze React dla kafelków (przesuwanie nie miesza stanu)

function TileImage({
  imageUrl,
  onChange,
  onResult,
}: {
  imageUrl: string;
  onChange: (url: string) => void;
  onResult: (r: ActionResult) => void;
}) {
  const upload = useImageUpload({
    onUploaded: (urls) => {
      if (urls[0]) onChange(urls[0]);
    },
    successHint: 'Kliknij „Zapisz sekcję”, żeby utrwalić.',
    onToast: (t) => {
      if (!t) return;
      onResult(t.type === "error" ? { ok: false, error: t.message } : { ok: true, message: t.message });
    },
  });

  return (
    <div
      {...upload.dropProps}
      className={`border-2 border-dashed rounded-xl p-4 flex flex-col items-start gap-3 ${
        upload.isDragging ? "border-[var(--color-gold)]" : "border-[var(--border)]"
      }`}
    >
      {imageUrl && (
        <div className="relative w-40 aspect-[4/3] rounded-lg overflow-hidden">
          <Image src={imageUrl} alt="" fill sizes="160px" className="object-cover" />
        </div>
      )}
      <div className="flex items-center gap-3 flex-wrap text-xs">
        <label className="cursor-pointer px-3 py-1.5 border border-[var(--color-gold)] text-[var(--color-gold)] rounded-full uppercase tracking-widest hover:bg-[var(--color-gold)] hover:text-[var(--bg)] transition-colors">
          {imageUrl ? "Zmień zdjęcie" : "Wybierz zdjęcie"}
          <input className="hidden" {...upload.inputProps} multiple={false} />
        </label>
        {imageUrl && (
          <button type="button" onClick={() => onChange("")} className="text-red-600 hover:underline">
            Usuń zdjęcie
          </button>
        )}
        {upload.uploading && <span className="text-[var(--muted)]">{upload.progressText}</span>}
        {!upload.uploading && <span className="text-[var(--muted)]">albo przeciągnij plik tutaj</span>}
      </div>
    </div>
  );
}

export function ArticlesForm({ block, onResult }: BlockFormProps) {
  const c = block.content;
  const [heading, setHeading] = useState(cs(c.heading));
  const [headingDe, setHeadingDe] = useState(cs(c.heading_de));
  const [items, setItems] = useState<Tile[]>(() =>
    (Array.isArray(c.items) ? c.items : []).map((it) => {
      const o = (typeof it === "object" && it !== null ? it : {}) as Record<string, unknown>;
      return {
        key: nextKey++,
        title: cs(o.title),
        title_de: cs(o.title_de),
        excerpt: cs(o.excerpt),
        excerpt_de: cs(o.excerpt_de),
        image_url: cs(o.image_url),
        href: cs(o.href),
        cta_label: cs(o.cta_label),
        cta_label_de: cs(o.cta_label_de),
      };
    })
  );
  const [saving, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);

  // Guard niezapisanych zmian słucha tylko zdarzeń input/change — przesuwanie,
  // usuwanie, dodawanie i upload zdjęcia zgłaszamy mu sztucznym zdarzeniem.
  function markDirty() {
    formRef.current?.dispatchEvent(new Event("input", { bubbles: true }));
  }

  // Po kluczu, nie po indeksie: spóźniony wynik uploadu trafia do kafelka,
  // który go zaczął (albo przepada, jeśli kafelek usunięto).
  function setItem(key: number, patch: Partial<Tile>) {
    setItems((prev) => prev.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  }

  function move(i: number, delta: -1 | 1) {
    setItems((prev) => {
      const t = i + delta;
      if (t < 0 || t >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[t]] = [next[t], next[i]];
      return next;
    });
    markDirty();
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      onResult(
        await updateContentBlock(block.id, {
          heading,
          heading_de: headingDe,
          items: items.map(({ title, title_de, excerpt, excerpt_de, image_url, href, cta_label, cta_label_de }) => ({
            title, title_de, excerpt, excerpt_de, image_url, href, cta_label, cta_label_de,
          })),
        })
      );
    });
  }

  const arrowCls =
    "w-7 h-7 flex items-center justify-center rounded-full border border-[var(--border)] text-xs hover:border-[var(--color-gold)] disabled:opacity-30 disabled:hover:border-[var(--border)]";

  return (
    <form ref={formRef} onSubmit={submit} className="flex flex-col gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Nagłówek (opcjonalnie)">
          <input value={heading} onChange={(e) => setHeading(e.target.value)} maxLength={200} className={inputCls} />
        </Field>
        <Field label="Nagłówek (DE)">
          <input value={headingDe} onChange={(e) => setHeadingDe(e.target.value)} maxLength={200} className={inputCls} />
        </Field>
      </div>

      {items.map((item, i) => (
        <div key={item.key} className="border border-[var(--border)] rounded-xl p-4 flex gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
            <p className="sm:col-span-2 text-xs font-sans uppercase tracking-widest text-[var(--muted)]">
              Kafelek {i + 1}
            </p>
            <Field label="Tytuł" required>
              <input value={item.title} onChange={(e) => setItem(item.key, { title: e.target.value })} maxLength={200} className={inputCls} />
            </Field>
            <Field label="Tytuł (DE)">
              <input value={item.title_de} onChange={(e) => setItem(item.key, { title_de: e.target.value })} maxLength={200} className={inputCls} />
            </Field>
            <Field label="Krótki opis" hint="Na stronie widać ok. 3 linijki.">
              <textarea value={item.excerpt} onChange={(e) => setItem(item.key, { excerpt: e.target.value })} rows={3} maxLength={300} className={inputCls} />
            </Field>
            <Field label="Krótki opis (DE)">
              <textarea value={item.excerpt_de} onChange={(e) => setItem(item.key, { excerpt_de: e.target.value })} rows={3} maxLength={300} className={inputCls} />
            </Field>
            <Field label="Tekst przycisku" hint="Zostaw puste — pokaże się „Czytaj dalej”.">
              <input value={item.cta_label} onChange={(e) => setItem(item.key, { cta_label: e.target.value })} maxLength={200} className={inputCls} placeholder="Czytaj dalej" />
            </Field>
            <Field label="Tekst przycisku (DE)">
              <input value={item.cta_label_de} onChange={(e) => setItem(item.key, { cta_label_de: e.target.value })} maxLength={200} className={inputCls} placeholder="Weiterlesen" />
            </Field>
            <Field label="Link do artykułu" required>
              <input
                value={item.href}
                onChange={(e) => setItem(item.key, { href: e.target.value })}
                maxLength={500}
                className={inputCls}
                placeholder="np. /jak-wybrac-naroznik-do-salonu"
              />
            </Field>
            <Field label="Zdjęcie" composite>
              <TileImage imageUrl={item.image_url} onChange={(url) => {
                  setItem(item.key, { image_url: url });
                  markDirty();
                }}
                onResult={onResult} />
            </Field>
          </div>
          <div className="flex flex-col gap-1.5 self-start shrink-0">
            <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Przesuń kafelek ${i + 1} wyżej`} className={arrowCls}>
              ↑
            </button>
            <button type="button" onClick={() => move(i, 1)} disabled={i === items.length - 1} aria-label={`Przesuń kafelek ${i + 1} niżej`} className={arrowCls}>
              ↓
            </button>
            <button
              type="button"
              onClick={() => {
                setItems((prev) => prev.filter((_, xi) => xi !== i));
                markDirty();
              }}
              aria-label={`Usuń kafelek ${i + 1}`}
              className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-red-100 dark:hover:bg-red-950 text-red-600"
            >
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="M18 6 6 18M6 6l12 12" /></svg>
            </button>
          </div>
        </div>
      ))}

      <button
        type="button"
        disabled={items.length >= MAX_TILES}
        onClick={() => {
          setItems((prev) => [
            ...prev,
            { key: nextKey++, title: "", title_de: "", excerpt: "", excerpt_de: "", image_url: "", href: "", cta_label: "", cta_label_de: "" },
          ]);
          markDirty();
        }}
        className="self-start px-4 py-2 text-xs font-sans uppercase tracking-widest border border-[var(--color-gold)] text-[var(--color-gold)] rounded-full hover:bg-[var(--color-gold)] hover:text-[var(--bg)] transition-colors disabled:opacity-40"
      >
        + Dodaj kafelek
      </button>

      <SaveButton saving={saving} />
    </form>
  );
}
