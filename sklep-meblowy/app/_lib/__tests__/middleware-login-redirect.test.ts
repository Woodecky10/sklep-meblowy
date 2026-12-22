import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }),
}));

import { updateSession } from "../supabase/middleware";
import { safeNextPath } from "../safe-redirect";

const ID = "11111111-2222-3333-4444-555555555555";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://xyz.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
});
afterEach(() => vi.unstubAllEnvs());

async function cel(path: string): Promise<URL> {
  const res = await updateSession(new NextRequest(`https://sklep.example.com${path}`));
  return new URL(res.headers.get("location")!);
}

describe("niezalogowany na /konto/*", () => {
  it.each([`/konto/zamowienia/${ID}`, "/konto", "/konto/zamowienia"])(
    "%s: logowanie z adresem powrotu",
    async (path) => {
      const url = await cel(path);
      expect(url.pathname).toBe("/logowanie");
      expect(url.search).toBe(`?next=${encodeURIComponent(path)}`);
      expect(safeNextPath(url.searchParams.get("next"))).toBe(path);
    }
  );

  it("nie przenosi query żądania", async () => {
    const url = await cel("/konto?next=//zly.example.com");
    expect(url.search).toBe("?next=%2Fkonto");
  });
});
