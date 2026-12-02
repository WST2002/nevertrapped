/** Builds every fixture once before the suite runs (see test/helpers/fixtures.ts). */
export async function setup(): Promise<void> {
  const { buildAllFixtures } = await import('./helpers/fixtures');
  await buildAllFixtures();
}