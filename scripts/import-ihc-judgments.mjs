import { importJudgments } from './high-court-import.mjs';

if (process.argv[1]?.endsWith('import-ihc-judgments.mjs')) {
  const [dir, ...flags] = process.argv.slice(2);
  importJudgments('ihc', dir?.startsWith('--') ? undefined : dir, { merge: [dir, ...flags].includes('--merge') }).catch((error) => { console.error(error.message); process.exitCode = 1; });
}
