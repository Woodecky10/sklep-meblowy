import { describe, it, expect } from "vitest";
import { contactComplaintPath } from "../complaint-links";

describe("contactComplaintPath", () => {
  it("bez numeru zamówienia", () =>
    expect(contactComplaintPath()).toBe("/kontakt?temat=reklamacja#formularz"));

  it("z numerem zamówienia", () =>
    expect(contactComplaintPath(123)).toBe(
      "/kontakt?temat=reklamacja&zamowienie=123#formularz"
    ));
});
