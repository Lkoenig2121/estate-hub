import { Prisma } from "@estatehub/database";

export const Decimal = Prisma.Decimal;
export type DecimalValue = Prisma.Decimal;

export const ZERO = new Decimal(0);

export function dec(value: Prisma.Decimal | string | number | null | undefined): Prisma.Decimal {
  if (value === null || value === undefined) return new Decimal(0);
  return new Decimal(value);
}

export function sum(values: (Prisma.Decimal | string | number | null | undefined)[]): Prisma.Decimal {
  return values.reduce<Prisma.Decimal>((acc, v) => acc.plus(dec(v)), new Decimal(0));
}

/** Two-decimal string for the wire. */
export const money = (value: Prisma.Decimal | string | number | null | undefined) => dec(value).toFixed(2);
export const moneyOrNull = (value: Prisma.Decimal | string | number | null | undefined) =>
  value === null || value === undefined ? null : dec(value).toFixed(2);

export const toNumber = (value: Prisma.Decimal | string | number | null | undefined) => dec(value).toNumber();

export function percent(part: number, whole: number, digits = 1): number {
  if (!whole) return 0;
  const factor = 10 ** digits;
  return Math.round((part / whole) * 100 * factor) / factor;
}
