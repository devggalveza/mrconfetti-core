import { describe, expect, it } from "vitest";

import {
  CalendarDateSchema,
  CentavosSchema,
  decimalStringToCentavos,
  OpaqueIdSchema,
  UtcEpochMsSchema,
} from "../../../packages/db/src/conventions";

const MAX_SAFE = Number.MAX_SAFE_INTEGER;
const MIN_SAFE = Number.MIN_SAFE_INTEGER;
const MAX_EPOCH_MS = 8_640_000_000_000_000;
const MIN_EPOCH_MS = -8_640_000_000_000_000;

describe("OpaqueIdSchema", () => {
  it("accepts canonical UUID identifiers", () => {
    const ids = [
      "550e8400-e29b-41d4-a716-446655440000",
      "0190f5a0-7b8c-7def-8abc-1234567890ab",
    ];

    for (const id of ids) {
      expect(OpaqueIdSchema.parse(id)).toBe(id);
    }
  });

  it("rejects human-readable codes and non-UUID strings", () => {
    const invalid = [
      "SKU-0001",
      "prod_123",
      "12345",
      "",
      "550e8400-e29b-41d4-a716-44665544000",
      "550e8400-e29b-41d4-a716-446655440000 ",
      "550e8400e29b41d4a716446655440000",
      "not-a-uuid",
    ];

    for (const id of invalid) {
      expect(OpaqueIdSchema.safeParse(id).success).toBe(false);
    }
  });
});

describe("CentavosSchema", () => {
  it("accepts signed safe integer centavos including the boundaries", () => {
    for (const value of [0, 1, -1, 12345, -12345, MAX_SAFE, MIN_SAFE]) {
      expect(CentavosSchema.parse(value)).toBe(value);
    }
  });

  it("rejects fractions, non-finite values, strings and unsafe integers", () => {
    const invalid = [
      1.5,
      -0.01,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      "100",
      MAX_SAFE + 1,
      MIN_SAFE - 1,
    ];

    for (const value of invalid) {
      expect(CentavosSchema.safeParse(value).success).toBe(false);
    }
  });
});

describe("decimalStringToCentavos", () => {
  it("converts exact decimal strings without rounding", () => {
    expect(decimalStringToCentavos("0")).toBe(0);
    expect(decimalStringToCentavos("0.00")).toBe(0);
    expect(decimalStringToCentavos("-0")).toBe(0);
    expect(decimalStringToCentavos("0.01")).toBe(1);
    expect(decimalStringToCentavos("0.1")).toBe(10);
    expect(decimalStringToCentavos("12.3")).toBe(1230);
    expect(decimalStringToCentavos("123.45")).toBe(12345);
    expect(decimalStringToCentavos("-123.45")).toBe(-12345);
    expect(decimalStringToCentavos("+1.50")).toBe(150);
    expect(decimalStringToCentavos("0001.05")).toBe(105);
  });

  it("handles the safe integer boundaries without float loss", () => {
    expect(decimalStringToCentavos("90071992547409.91")).toBe(MAX_SAFE);
    expect(decimalStringToCentavos("-90071992547409.91")).toBe(MIN_SAFE);
  });

  it("rejects malformed decimals, extra precision and unsafe ranges", () => {
    const invalid = [
      "",
      " ",
      "1 ",
      "1.234",
      "1.",
      ".5",
      "1,50",
      "1e2",
      "0x10",
      "abc",
      "12.34.56",
      "-",
      "+",
      "--1",
      "90071992547409.92",
      "-90071992547409.92",
      "999999999999999999999999.99",
    ];

    for (const value of invalid) {
      expect(() => decimalStringToCentavos(value)).toThrow();
    }
  });
});

describe("UtcEpochMsSchema", () => {
  it("accepts valid UTC epoch millisecond values", () => {
    for (const value of [0, 1, -1, 1_700_000_000_000, MAX_EPOCH_MS, MIN_EPOCH_MS]) {
      expect(UtcEpochMsSchema.parse(value)).toBe(value);
    }
  });

  it("rejects fractional, non-finite, out-of-range and non-number values", () => {
    const invalid = [
      0.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      "1700000000000",
      MAX_EPOCH_MS + 1,
      MIN_EPOCH_MS - 1,
    ];

    for (const value of invalid) {
      expect(UtcEpochMsSchema.safeParse(value).success).toBe(false);
    }
  });
});

describe("CalendarDateSchema", () => {
  it("accepts strict calendar dates including leap days", () => {
    const valid = [
      "2024-02-29",
      "2000-02-29",
      "2023-03-01",
      "2024-12-31",
      "0001-01-01",
      "9999-12-31",
    ];

    for (const value of valid) {
      expect(CalendarDateSchema.parse(value)).toBe(value);
    }
  });

  it("rejects impossible dates and non-YYYY-MM-DD shapes", () => {
    const invalid = [
      "2023-02-29",
      "1900-02-29",
      "2024-02-30",
      "2024-04-31",
      "2024-13-01",
      "2024-00-10",
      "2024-01-00",
      "2024-1-01",
      "2024-01-1",
      "24-01-01",
      "2024-01-01T00:00:00Z",
      " 2024-01-01",
      "2024-01-01 ",
      "10000-01-01",
      "",
      "20240101",
      20240101,
    ];

    for (const value of invalid) {
      expect(CalendarDateSchema.safeParse(value).success).toBe(false);
    }
  });
});
