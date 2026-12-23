/** Add the judgments downloaded by fetch-sc-judgments.mjs to the Supreme Court library, keeping what is there. */
import { importJudgments } from './high-court-import.mjs';

if (process.argv[1]?.endsWith('import-sc-latest-judgments.mjs')) {
  const dir = process.argv[2];
  importJudgments('sc', dir?.startsWith('--') ? undefined : dir, { merge: true }).catch((error) => { console.error(error.message); process.exitCode = 1; });
}
