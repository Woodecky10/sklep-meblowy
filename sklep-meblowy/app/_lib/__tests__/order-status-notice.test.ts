import { describe, it, expect } from "vitest";
import { hasUnseenStatusChange, countUnseenStatusChanges } from "@/app/_lib/order-status-notice";

describe("hasUnseenStatusChange", () => {
  it("nowe zamówienie bez zmiany statusu nie jest powiadomieniem", () => {
    expect(hasUnseenStatusChange({ status_updated_at: null, status_seen_at: null })).toBe(false);
  });

  it("zmiana statusu, której klient jeszcze nie widział", () => {
    expect(
      hasUnseenStatusChange({ status_updated_at: "2026-12-04T10:00:00Z", status_seen_at: null })
    ).toBe(true);
  });

  it("gaśnie po obejrzeniu", () => {
    expect(
      hasUnseenStatusChange({
        status_updated_at: "2026-12-04T10:00:00Z",
        status_seen_at: "2026-12-04T10:05:00Z",
      })
    ).toBe(false);
  });

  it("kolejna zmiana po obejrzeniu zapala powiadomienie ponownie", () => {
    expect(
      hasUnseenStatusChange({
        status_updated_at: "2026-12-06T08:00:00Z",
        status_seen_at: "2026-12-04T10:05:00Z",
      })
    ).toBe(true);
  });

  it("porównuje chwile, nie napisy (różne zapisy tej samej strefy)", () => {
    expect(
      hasUnseenStatusChange({
        status_updated_at: "2026-12-04T10:00:00+00:00",
        status_seen_at: "2026-12-04T11:30:00+01:00",
      })
    ).toBe(false);
  });

  it("przed migracją 88 kolumny nie ma (undefined) — żadnych powiadomień", () => {
    expect(hasUnseenStatusChange({ status_updated_at: "2026-12-04T10:00:00Z" })).toBe(false);
  });
});

describe("countUnseenStatusChanges", () => {
  it("liczy tylko zamówienia z nieobejrzaną zmianą", () => {
    expect(
      countUnseenStatusChanges([
        { status_updated_at: "2026-12-04T10:00:00Z", status_seen_at: null },
        { status_updated_at: "2026-12-04T10:00:00Z", status_seen_at: "2026-12-05T10:00:00Z" },
        { status_updated_at: null, status_seen_at: null },
        { status_updated_at: "2026-12-06T10:00:00Z", status_seen_at: "2026-12-05T10:00:00Z" },
      ])
    ).toBe(2);
  });
});
