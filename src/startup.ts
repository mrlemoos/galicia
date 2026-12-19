import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanSpecs, scanSummary } from './check-specs.ts';

const mode = process.argv[2];
// Plugin hook runs from plugin cache; project comes from Claude. Installed copy sits in .galicia.
const project = mode === 'claude-plugin'
  ? process.env.CLAUDE_PROJECT_DIR
  : resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Project-local Galicia install owns its startup hook; plugin stays silent to avoid duplicate context.
if (!project || mode === 'claude-plugin' && existsSync(resolve(project, '.galicia/startup.ts'))) {
  console.log('{}');
} else {
  try {
    const summary = scanSummary(await scanSpecs(project));
    if (mode === 'cursor') console.log(JSON.stringify({ additional_context: summary }));
    else console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: summary } }));
  } catch (error) {
    console.error(`Galicia spec scan failed: ${(error as Error).message}`);
    console.log('{}');
  }
}
