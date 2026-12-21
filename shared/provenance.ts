import { z } from 'zod';
import {
  CALCULATION_BASES,
  DATA_ORIGINS,
  QUALITY_FLAGS,
} from './enums.ts';

export const dataOriginSchema = z.enum(DATA_ORIGINS);
export const calculationBasisSchema = z.enum(CALCULATION_BASES);
export const qualityFlagSchema = z.enum(QUALITY_FLAGS);

export const provenanceMetaSchema = z.strictObject({
  batchCode: z.string().min(1).max(64),
  dataOrigin: dataOriginSchema,
  calculationBasis: calculationBasisSchema,
  qualityFlag: qualityFlagSchema,
  isSynthetic: z.boolean(),
  recordedAt: z.iso.datetime({ offset: true }),
  sourceLabel: z.string().min(1).max(160),
});

export type ProvenanceMeta = z.infer<typeof provenanceMetaSchema>;

export function isSyntheticOrigin(origin: (typeof DATA_ORIGINS)[number]): boolean {
  return origin === 'SYNTHETIC_DEMO';
}
