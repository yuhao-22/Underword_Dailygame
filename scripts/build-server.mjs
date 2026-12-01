import { build } from 'esbuild';
import { mkdir, copyFile } from 'node:fs/promises';
import { isBuiltin } from 'node:module';

const result = await build({
  entryPoints: ['src/server/index.ts'],
  outfile: 'dist/server/index.cjs',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  minify: true,
  sourcemap: true,
  metafile: true,
});

// Reddit runs the single server bundle without this checkout's node_modules.
for (const output of Object.values(result.metafile.outputs)) {
  for (const dependency of output.imports) {
    if (dependency.external && !isBuiltin(dependency.path)) throw new Error(`Server dependency was not bundled: ${dependency.path}`);
  }
}

await mkdir('dist/client/licenses', { recursive: true });
await Promise.all([
  ['@fontsource/lora', 'Lora'],
  ['@fontsource/dm-sans', 'DM-Sans'],
  ['lucide', 'Lucide'],
].map(([dependency, name]) => copyFile(`node_modules/${dependency}/LICENSE`, `dist/client/licenses/${name}.txt`)));
await copyFile('node_modules/an-array-of-english-words/license', 'dist/client/licenses/English-word-list.txt');
