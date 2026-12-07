import { describe, expect, it } from "vitest";
import { assetUrl, buildQuery } from "./api";
import { enumLabel, formatBytes, formatDate, formatMoney, formatMoneyCompact, monthLabel } from "./format";

describe("formatting", () => {
  it("formats money from decimal strings", () => {
    expect(formatMoney("1450.5", { cents: true })).toBe("$1,450.50");
    expect(formatMoney(189925)).toBe("$189,925");
    expect(formatMoney(null)).toBe("—");
  });
  it("compacts axis values", () => {
    expect(formatMoneyCompact(1_250_000)).toBe("$1.3M");
    expect(formatMoneyCompact(12_400)).toBe("$12k");
    expect(formatMoneyCompact(950)).toBe("$950");
  });
  it("renders date-only values in UTC so they never shift a day", () => {
    expect(formatDate("2026-12-01")).toBe("Dec 1, 2026");
    expect(formatDate(null)).toBe("—");
  });
  it("labels months and enums", () => {
    expect(monthLabel("2026-03")).toBe("Mar");
    expect(enumLabel("ADDITIONAL_INFO_REQUIRED")).toBe("Additional Info Required");
    expect(enumLabel("MANAGER")).toBe("Property Manager");
    expect(enumLabel("IN_PROGRESS")).toBe("In progress");
  });
  it("formats file sizes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
  });
});

describe("api helpers", () => {
  it("builds query strings without empty values", () => {
    expect(buildQuery({ a: "1", b: "", c: undefined, d: ["X", "Y"], e: 0 })).toBe("?a=1&d=X%2CY&e=0");
    expect(buildQuery({})).toBe("");
  });
  it("prefixes API-served assets and passes external URLs through", () => {
    expect(assetUrl("/api/properties/p/images/i/file")).toBe("http://localhost:8000/api/properties/p/images/i/file");
    expect(assetUrl("https://images.example.com/a.jpg")).toBe("https://images.example.com/a.jpg");
    expect(assetUrl(null)).toBeNull();
  });
});
