import { describe, it, expect, vi, beforeEach } from "vitest";
import type { CategoryNode } from "@/app/_lib/category-tree";

// Warunek 3 recenzji gałęzi feat/kategorie-drzewo: FK 23503 (rodzic-widmo) nie
// może wyciekać jako surowy błąd Postgresa, a validateParent musi rozróżniać
// "rodzic w ogóle nie istnieje" od "rodzic istnieje, ale jest potomkiem" —
// dwie różne sytuacje, dwa różne komunikaty. Testujemy TYLKO tę gałąź logiki;
// resztę actions.ts (reorder, delete, sluggery) pokrywają istniejące testy
// czystej logiki w category-tree.test.ts.

type Result = { data?: unknown; error?: { code: string; message: string } | null };

type FakeClient = {
  ops: { table: string; op: string; args: unknown[] }[];
  from: (table: string) => unknown;
};

// Kolejka odpowiedzi per tabela — jeden wpis na jedno wywołanie `.from(table)`.
function makeClient(cfg: { tables?: Record<string, Result[]> }): FakeClient {
  const tableQueues: Record<string, Result[]> = { ...(cfg.tables ?? {}) };

  const client: FakeClient = {
    ops: [],
    from(table: string) {
      const result = tableQueues[table]?.shift() ?? {};
      const payload = { data: result.data ?? null, error: result.error ?? null };
      const builder: Record<string, unknown> = {
        then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
          Promise.resolve(payload).then(resolve, reject),
      };
      for (const method of ["select", "insert", "update", "delete", "eq", "single", "maybeSingle"]) {
        builder[method] = (...args: unknown[]) => {
          client.ops.push({ table, op: method, args });
          return builder;
        };
      }
      return builder;
    },
  };
  return client;
}

let current: FakeClient;
let allNodes: CategoryNode[];

vi.mock("@/app/_lib/supabase/server", () => ({
  createAdminClient: async () => current,
  createClient: async () => current,
}));

vi.mock("@/app/_lib/admin", () => ({
  requireAdmin: async () => undefined,
  isAdmin: () => true,
}));

vi.mock("@/app/_lib/categories", () => ({
  getAllCategories: async () => allNodes,
  invalidateCategoriesCache: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const recomputeMock = vi.hoisted(() =>
  vi.fn(async (): Promise<{ updated: number; ok: boolean }> => ({ updated: 0, ok: true }))
);
vi.mock("@/app/_lib/fabric-surcharge-recompute", () => ({
  recomputeFabricSurcharges: recomputeMock,
  RECOMPUTE_FAILED_SAVE_GROUP: "RECOMPUTE_FAILED_SAVE_GROUP",
}));

import { createCategory, updateCategory } from "../actions";

function formData(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

function node(over: Partial<CategoryNode>): CategoryNode {
  return {
    id: "id",
    slug: "slug",
    label: "Label",
    label_de: null,
    parent_id: null,
    sort_order: 0,
    active: true,
    crossSellCategories: [],
    ...over,
  };
}

const PARENT_NOT_FOUND = "Wybrana kategoria-rodzic już nie istnieje — odśwież stronę.";

beforeEach(() => {
  vi.clearAllMocks();
  // Drzewo: A (root) → B (dziecko A) → C (dziecko B); D osobny root.
  allNodes = [
    node({ id: "a", slug: "sofy", label: "Sofy", parent_id: null }),
    node({ id: "b", slug: "sofy-narozne", label: "Narożne", parent_id: "a" }),
    node({ id: "c", slug: "sofy-narozne-xl", label: "XL", parent_id: "b" }),
    node({ id: "d", slug: "fotele", label: "Fotele", parent_id: null }),
  ];
});

describe("createCategory — FK 23503 na parent_id", () => {
  it("rodzic zniknął tuż przed insertem → komunikat po polsku, nie surowy błąd Postgresa", async () => {
    current = makeClient({
      tables: {
        categories: [
          {
            error: {
              code: "23503",
              message:
                'insert or update on table "categories" violates foreign key constraint "categories_parent_id_fkey"',
            },
          },
        ],
      },
    });

    const res = await createCategory(
      formData({ label: "Komody", parent_id: "widmo-id" })
    );

    expect(res).toEqual({ ok: false, error: PARENT_NOT_FOUND });
  });

  it("kolizja sluga (23505) zostaje nietknięta — komunikat o duplikacie", async () => {
    current = makeClient({
      tables: {
        categories: [
          { error: { code: "23505", message: "duplicate key value violates ..." } },
        ],
      },
    });

    const res = await createCategory(formData({ label: "Sofy", slug: "sofy" }));

    expect(res).toEqual({
      ok: false,
      error:
        'Adres "sofy" jest już zajęty przez kategorię „Sofy”. Zostaw pole „Slug” puste — adres dobierze się sam.',
    });
  });
});

// 2026-12-23: „Narożniki” mają historyczny slug "salon", więc dodanie „Salon”
// pod „Pomieszczenia” kończyło się komunikatem, że kategoria już istnieje.
describe("createCategory — wolny slug, gdy adres z nazwy jest zajęty", () => {
  const insertedSlug = () =>
    (current.ops.find((o) => o.op === "insert")?.args[0] as { slug: string } | undefined)?.slug;

  beforeEach(() => {
    allNodes = [
      node({ id: "m", slug: "meble", label: "Meble" }),
      node({ id: "n", slug: "salon", label: "Narożniki", parent_id: "m" }),
      node({ id: "p", slug: "pomieszczenia", label: "Pomieszczenia" }),
    ];
    current = makeClient({ tables: { categories: [{}] } });
  });

  it("adres zajęty przez inną kategorię → przedrostek rodzica", async () => {
    const res = await createCategory(formData({ label: "Salon", parent_id: "p" }));
    expect(res).toEqual({ ok: true, message: 'Kategoria "Salon" dodana' });
    expect(insertedSlug()).toBe("pomieszczenia-salon");
  });

  it("przedrostek też zajęty → kolejny numer", async () => {
    allNodes.push(node({ id: "x", slug: "pomieszczenia-salon", label: "Inna" }));
    await createCategory(formData({ label: "Salon", parent_id: "p" }));
    expect(insertedSlug()).toBe("pomieszczenia-salon-2");
  });

  it("bez rodzica → sam numer", async () => {
    await createCategory(formData({ label: "Salon" }));
    expect(insertedSlug()).toBe("salon-2");
  });

  it("adres wolny → bez zmian", async () => {
    await createCategory(formData({ label: "Jadalnia", parent_id: "p" }));
    expect(insertedSlug()).toBe("jadalnia");
  });

  it("ta sama nazwa w tym samym miejscu → błąd, bez zapisu", async () => {
    allNodes.push(node({ id: "s", slug: "pomieszczenia-salon", label: "Salon", parent_id: "p" }));
    const res = await createCategory(formData({ label: " salon ", parent_id: "p" }));
    expect(res).toEqual({ ok: false, error: "Kategoria „Salon” już jest w tym miejscu" });
    expect(insertedSlug()).toBeUndefined();
  });
});

describe("updateCategory — validateParent rozdziela dwa przypadki", () => {
  it("rodzic o podanym id nie istnieje w ogóle → PARENT_NOT_FOUND, baza NIE jest wołana", async () => {
    current = makeClient({ tables: {} });

    const res = await updateCategory(
      formData({ id: "a", label: "Sofy", parent_id: "widmo-id" })
    );

    expect(res).toEqual({ ok: false, error: PARENT_NOT_FOUND });
    // Walidacja musi odciąć zapis PRZED zapytaniem do bazy.
    expect(current.ops.some((o) => o.table === "categories" && o.op === "update")).toBe(
      false
    );
  });

  it("rodzic istnieje, ale jest własnym potomkiem → stary komunikat o cyklu, nie PARENT_NOT_FOUND", async () => {
    current = makeClient({ tables: {} });

    // "a" próbuje przenieść się pod "b", które jest DZIECKIEM "a".
    const res = await updateCategory(
      formData({ id: "a", label: "Sofy", parent_id: "b" })
    );

    expect(res).toEqual({
      ok: false,
      error:
        "Nie można przenieść kategorii pod jej własną podkategorię — najpierw przenieś podkategorię",
    });
    expect(current.ops.some((o) => o.table === "categories" && o.op === "update")).toBe(
      false
    );
  });

  it("rodzic istnieje i nie jest potomkiem → zapis przechodzi do bazy", async () => {
    current = makeClient({
      tables: { categories: [{ error: null }] },
    });

    const res = await updateCategory(
      formData({ id: "a", label: "Sofy", parent_id: "d" })
    );

    expect(res.ok).toBe(true);
    expect(current.ops.some((o) => o.table === "categories" && o.op === "update")).toBe(
      true
    );
  });

  it("wyścig: walidacja przeszła, ale baza i tak oddaje 23503 (rodzic zniknął w międzyczasie)", async () => {
    current = makeClient({
      tables: {
        categories: [
          {
            error: {
              code: "23503",
              message:
                'insert or update on table "categories" violates foreign key constraint "categories_parent_id_fkey"',
            },
          },
        ],
      },
    });

    const res = await updateCategory(
      formData({ id: "a", label: "Sofy", parent_id: "d" })
    );

    expect(res).toEqual({ ok: false, error: PARENT_NOT_FOUND });
  });
});

describe("rozmiar domyślny do dopłat za tkaninę", () => {
  const updateOps = () =>
    current.ops.filter((o) => o.table === "categories" && o.op === "update");
  const insertOps = () =>
    current.ops.filter((o) => o.table === "categories" && o.op === "insert");

  it("formularz bez pola: brak odczytu fabric_sizes, brak klucza w update, brak przeliczenia", async () => {
    current = makeClient({ tables: { categories: [{ error: null }] } });
    const res = await updateCategory(formData({ id: "a", label: "Sofy" }));
    expect(res.ok).toBe(true);
    expect(current.ops.some((o) => o.table === "fabric_sizes")).toBe(false);
    expect(JSON.stringify(updateOps()[0].args)).not.toContain("default_fabric_size_id");
    expect(recomputeMock).not.toHaveBeenCalled();
  });

  // Kolejka „categories": najpierw odczyt bieżącego rozmiaru, potem update.
  const stored = (id: string | null) => ({ data: { id: "a", default_fabric_size_id: id } });

  it("update ze zmienionym id zapisuje je i przelicza dopłaty", async () => {
    current = makeClient({
      tables: {
        fabric_sizes: [{ data: [{ id: "s-fotel" }] }],
        categories: [stored(null), { error: null }],
      },
    });
    const res = await updateCategory(
      formData({ id: "a", label: "Sofy", default_fabric_size_id: "s-fotel" })
    );
    expect(res.ok).toBe(true);
    expect(updateOps()[0].args[0]).toMatchObject({ default_fabric_size_id: "s-fotel" });
    expect(recomputeMock).toHaveBeenCalledTimes(1);
  });

  it("update z pustą wartością zapisuje null i przelicza, gdy rozmiar był ustawiony", async () => {
    current = makeClient({
      tables: {
        fabric_sizes: [{ data: [{ id: "s-fotel" }] }],
        categories: [stored("s-fotel"), { error: null }],
      },
    });
    await updateCategory(formData({ id: "a", label: "Sofy", default_fabric_size_id: "" }));
    expect(updateOps()[0].args[0]).toMatchObject({ default_fabric_size_id: null });
    expect(recomputeMock).toHaveBeenCalledTimes(1);
  });

  it("rozmiar bez zmian (zapis samej nazwy) → bez przeliczenia", async () => {
    current = makeClient({
      tables: {
        fabric_sizes: [{ data: [{ id: "s-fotel" }] }],
        categories: [stored("s-fotel"), { error: null }],
      },
    });
    const res = await updateCategory(
      formData({ id: "a", label: "Sofy nowe", default_fabric_size_id: "s-fotel" })
    );
    expect(res.ok).toBe(true);
    expect(updateOps()).toHaveLength(1);
    expect(recomputeMock).not.toHaveBeenCalled();
  });

  it("baza bez kolumny (undefined) i puste pole → traktowane jak null, bez przeliczenia", async () => {
    current = makeClient({
      tables: {
        fabric_sizes: [{ data: [] }],
        categories: [{ data: { id: "a" } }, { error: null }],
      },
    });
    await updateCategory(formData({ id: "a", label: "Sofy", default_fabric_size_id: "" }));
    expect(recomputeMock).not.toHaveBeenCalled();
  });

  it("błąd odczytu bieżącego rozmiaru → błąd, bez zapisu i bez przeliczenia", async () => {
    current = makeClient({
      tables: {
        fabric_sizes: [{ data: [{ id: "s-fotel" }] }],
        categories: [{ error: { code: "XX", message: "read boom" } }],
      },
    });
    const res = await updateCategory(
      formData({ id: "a", label: "Sofy", default_fabric_size_id: "s-fotel" })
    );
    expect(res).toEqual({ ok: false, error: "read boom" });
    expect(updateOps()).toHaveLength(0);
    expect(recomputeMock).not.toHaveBeenCalled();
  });

  it("nieudane przeliczenie → komunikat, że zapisano, ale nie przeliczono", async () => {
    recomputeMock.mockResolvedValueOnce({ updated: 0, ok: false });
    current = makeClient({
      tables: {
        fabric_sizes: [{ data: [{ id: "s-fotel" }] }],
        categories: [stored(null), { error: null }],
      },
    });
    const res = await updateCategory(
      formData({ id: "a", label: "Sofy", default_fabric_size_id: "s-fotel" })
    );
    expect(updateOps()).toHaveLength(1);
    expect(res).toEqual({ ok: false, error: "RECOMPUTE_FAILED_SAVE_GROUP" });
  });

  it("błąd odczytu fabric_sizes → błąd, bez zapisu i bez przeliczenia", async () => {
    current = makeClient({
      tables: { fabric_sizes: [{ error: { code: "XX", message: "boom" } }] },
    });
    const res = await updateCategory(
      formData({ id: "a", label: "Sofy", default_fabric_size_id: "s-fotel" })
    );
    expect(res).toEqual({ ok: false, error: "boom" });
    expect(updateOps()).toHaveLength(0);
    expect(recomputeMock).not.toHaveBeenCalled();
  });

  it("create ze znanym id wstawia je; nieznane id → null; bez przeliczenia", async () => {
    current = makeClient({
      tables: { fabric_sizes: [{ data: [{ id: "s-fotel" }] }], categories: [{ error: null }] },
    });
    await createCategory(formData({ label: "Komody", default_fabric_size_id: "s-nie-ma" }));
    expect(insertOps()[0].args[0]).toMatchObject({ default_fabric_size_id: null });
    expect(recomputeMock).not.toHaveBeenCalled();
  });
});
