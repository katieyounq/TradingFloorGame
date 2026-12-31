/**
 * Shared unit constants (engine-internal; not part of the UI contract).
 * BP: one basis point as a decimal rate. BP_PER_UNIT: basis points per 1.00 of rate (decimal × BP_PER_UNIT = bp).
 * DAYS_PER_YEAR: calendar days per year (option expiries and theta per calendar day).
 * VOL_POINT: vol points per 1.00 of vol (decimal vol × VOL_POINT = vol points; vega is per vol point).
 */
export const BP = 0.0001;
export const BP_PER_UNIT = 10000;
export const DAYS_PER_YEAR = 365;
export const VOL_POINT = 100;
