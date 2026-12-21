import 'dotenv/config';
import { closeDatabase } from '../index.ts';
import { runSyntheticSeed } from '../seed/index.ts';
import { runWaterIntelligenceSeedExtension } from '../seed/water-intelligence-ext.ts';

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run synthetic demo seed when NODE_ENV=production.');
  }
  const summary = await runSyntheticSeed();
  const extSummary = await runWaterIntelligenceSeedExtension();
  console.log('Seed completed (idempotent SYNTHETIC_DEMO):', JSON.stringify({ base: summary, stage7Ext: extSummary }));
}

main()
  .catch((error) => {
    console.error('Seed failed:', error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(async () => {
    await closeDatabase();
  });
