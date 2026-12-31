import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { it } from 'node:test';

const SRC = resolve(__dirname, '../../src');
const NODE_ONLY = /^(node:|crypto$|fs$|path$|zlib$|stream$|http$|https$|os$)/;

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
  });

/** Importaciones que llegan al navegador: se omiten las que son solo de tipos. */
const importsOf = (file: string): string[] =>
  [...readFileSync(file, 'utf8').matchAll(/^(?:import|export)\s+(?!type\b)[^;]*?from\s+'([^']+)'/gm)].map((m) => m[1]!);

function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith('@/') ? join(SRC, spec.slice(2)) : spec.startsWith('.') ? resolve(dirname(from), spec) : null;
  return base ? ([`${base}.ts`, `${base}.tsx`, join(base, 'index.ts')].find(existsSync) ?? null) : null;
}

it('ningún componente del navegador arrastra módulos de Node (crypto pesaba 325 KB en la portada)', () => {
  const offenders: string[] = [];
  for (const entry of files(SRC).filter((f) => /^['"]use client['"]/.test(readFileSync(f, 'utf8')))) {
    const seen = new Set<string>();
    const queue: Array<{ file: string; trail: string[] }> = [{ file: entry, trail: [relative(SRC, entry)] }];
    while (queue.length) {
      const { file, trail } = queue.shift()!;
      if (seen.has(file)) continue;
      seen.add(file);
      for (const spec of importsOf(file)) {
        if (NODE_ONLY.test(spec) || spec === 'server-only') offenders.push([...trail, spec].join(' → '));
        const next = resolveImport(file, spec);
        if (next) queue.push({ file: next, trail: [...trail, relative(SRC, next)] });
      }
    }
  }
  assert.deepEqual(offenders, []);
});
