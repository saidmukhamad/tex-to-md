import type { ConversionResult, Dialect } from './convert.ts';

export type ConversionRequest = { source: string; dialect: Dialect };
export type ConversionResponse = ConversionResult | { error: string; retryable: boolean };
