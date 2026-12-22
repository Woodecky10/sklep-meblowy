"use client";

import { useRef, useState, useTransition } from "react";
import {
  MAX_FILTERABLE_FEATURE_KEYS,
  type FeatureKeyStat,
} from "@/app/_lib/feature-filter";
import { optionParamSlug } from "@/app/_lib/option-filter";
import { updateFilterableFeatureKeys } from "./actions";

const LONG_LIST_THRESHOLD = 15;

function statText(s: { products: number; values: number } | undefined): string {
  const products = s?.products ?? 0;
  const values = s?.values ?? 0;
  return `${products} prod. · ${values} ${values === 1 ? "wartość" : "wartości"}`;
}

const smallBtn =
  "px-3 py-1.5 text-sm rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--fg)] hover:text-[var(--color-gold)] transition-colors disabled:opacity-40 disabled:hover:text-[var(--fg)]";

export default function FiltersEditor({
  initialKeys,
  stats,
}: {
  initialKeys: string[];
  stats: FeatureKeyStat[];
}) {
  const [keys, setKeys] = useState<string[]>(initialKeys);
  const [saving, startSave] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const sectionRef = useRef<HTMLDivElement>(null);

  // Po slugu URL (jak facety i dopasowanie w sklepie), nie po samej nazwie.
  const statByName = new Map<string, FeatureKeyStat>();
  for (const s of stats) {
    const slug = optionParamSlug(s.key);
    if (!statByName.has(slug)) statByName.set(slug, s);
  }
  const chosen = new Set(keys.map(optionParamSlug));
  const rest = stats.filter((s) => !chosen.has(optionParamSlug(s.key)));
  const full = keys.length >= MAX_FILTERABLE_FEATURE_KEYS;

  // Zdarzenie „input” oznacza sekcję jako zmienioną dla UnsavedChangesGuard.
  function markDirty() {
    sectionRef.current?.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= keys.length) return;
    const next = [...keys];
    [next[i], next[j]] = [next[j], next[i]];
    setKeys(next);
    setMsg(null);
    markDirty();
  }

  function remove(i: number) {
    setKeys(keys.filter((_, idx) => idx !== i));
    setMsg(null);
    markDirty();
  }

  function add(key: string) {
    if (full || chosen.has(optionParamSlug(key))) return;
    setKeys([...keys, key]);
    setMsg(null);
    markDirty();
  }

  function save() {
    setMsg(null);
    startSave(async () => {
      const res = await updateFilterableFeatureKeys(keys);
      setMsg(
        res.ok
          ? { ok: true, text: res.message ?? "Zapisano" }
          : { ok: false, text: res.error }
      );
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-serif text-[var(--fg)]">Filtry w sklepie</h1>
        <p className="text-sm text-[var(--muted)] mt-1">
          Parametry produktu pokazywane jako filtry na liście sklepu.
        </p>
      </div>

      <div
        ref={sectionRef}
        data-guard-section
        className="bg-[var(--card-bg)] border border-[var(--border)] rounded-2xl p-6 flex flex-col gap-6"
      >
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-sans uppercase tracking-widest text-[var(--muted)]">
            Pokazywane w sklepie (w tej kolejności)
          </h2>
          <ul className="flex flex-col gap-2">
            {keys.map((key, i) => (
              <li
                key={key}
                className="flex items-center gap-3 px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg)]"
              >
                <span className="w-6 text-sm text-[var(--muted)] text-right">{i + 1}</span>
                <span className="flex-1 text-[var(--fg)]">{key}</span>
                {(statByName.get(optionParamSlug(key))?.values ?? 0) > LONG_LIST_THRESHOLD && (
                  <span
                    className="text-xs text-amber-600"
                    title="Ponad 15 różnych wartości — filtr będzie długą listą"
                  >
                    ⚠ długa lista
                  </span>
                )}
                <span className="text-xs text-[var(--muted)]">
                  {statText(statByName.get(optionParamSlug(key)))}
                </span>
                <button
                  type="button"
                  onClick={() => move(i, -1)}
                  disabled={i === 0}
                  aria-label={`Przesuń „${key}” wyżej`}
                  className={smallBtn}
                >
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => move(i, 1)}
                  disabled={i === keys.length - 1}
                  aria-label={`Przesuń „${key}” niżej`}
                  className={smallBtn}
                >
                  ↓
                </button>
                <button
                  type="button"
                  onClick={() => remove(i)}
                  aria-label={`Usuń „${key}” z filtrów`}
                  className={smallBtn}
                >
                  Usuń
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-sans uppercase tracking-widest text-[var(--muted)]">
            Pozostałe parametry z produktów
          </h2>
          {rest.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">
              Wszystkie parametry z produktów są już filtrami.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {rest.map((s) => (
                <li
                  key={s.key}
                  className="flex items-center gap-3 px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg)]"
                >
                  <span className="flex-1 text-[var(--fg)]">{s.key}</span>
                  {s.values > LONG_LIST_THRESHOLD && (
                    <span
                      className="text-xs text-amber-600"
                      title="Ponad 15 różnych wartości — filtr będzie długą listą"
                    >
                      ⚠ długa lista
                    </span>
                  )}
                  <span className="text-xs text-[var(--muted)]">{statText(s)}</span>
                  <button
                    type="button"
                    onClick={() => add(s.key)}
                    disabled={full}
                    aria-label={`Dodaj „${s.key}” do filtrów`}
                    className={smallBtn}
                  >
                    + Dodaj
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={save}
            disabled={saving}
            data-guard-save
            className="px-6 py-3 bg-[var(--color-navy)] text-white font-sans font-semibold text-sm uppercase tracking-widest rounded-full hover:bg-[var(--color-gold)] transition-colors disabled:opacity-50"
          >
            {saving ? "Zapisuję..." : "Zapisz filtry"}
          </button>
          {msg && (
            <span
              className={msg.ok ? "text-green-600 text-sm" : "text-red-600 text-sm"}
              data-toast-type={msg.ok ? "success" : "error"}
            >
              {msg.text}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
