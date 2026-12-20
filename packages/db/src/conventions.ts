import { z } from "zod";

const MAX_SAFE_INTEGER = Number.MAX_SAFE_INTEGER;
const MIN_SAFE_INTEGER = Number.MIN_SAFE_INTEGER;
const MAX_SAFE_BIGINT = BigInt(MAX_SAFE_INTEGER);
const MIN_SAFE_BIGINT = BigInt(MIN_SAFE_INTEGER);
const MAX_EPOCH_MS = 8_640_000_000_000_000;
const MIN_EPOCH_MS = -MAX_EPOCH_MS;
const DECIMAL_PATTERN = /^[+-]?(\d+)(?:\.(\d{1,2}))?$/;
const CALENDAR_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAYS_PER_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export const OpaqueIdSchema = z.uuid();

export const CentavosSchema = z.number().int().min(MIN_SAFE_INTEGER).max(MAX_SAFE_INTEGER);

export const UtcEpochMsSchema = z.number().int().min(MIN_EPOCH_MS).max(MAX_EPOCH_MS);

export const CalendarDateSchema = z
  .string()
  .regex(CALENDAR_DATE_PATTERN)
  .refine((value) => {
    const match = CALENDAR_DATE_PATTERN.exec(value);
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (month < 1 || month > 12 || day < 1) return false;
    const daysInMonth = month === 2 && isLeapYear(year) ? 29 : DAYS_PER_MONTH[month - 1];
    return daysInMonth !== undefined && day <= daysInMonth;
  });

export function decimalStringToCentavos(value: string): number {
  const match = DECIMAL_PATTERN.exec(value);
  if (!match) {
    throw new Error("Invalid decimal string");
  }
  const sign = value.startsWith("-") ? -1n : 1n;
  const whole = BigInt(match[1] ?? "0");
  const fraction = BigInt((match[2] ?? "").padEnd(2, "0"));
  const centavos = sign * (whole * 100n + fraction);
  if (centavos < MIN_SAFE_BIGINT || centavos > MAX_SAFE_BIGINT) {
    throw new RangeError("Decimal string is out of safe integer range");
  }
  return centavos === 0n ? 0 : Number(centavos);
}
