import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanBriefLine } from '../../src/lib/llm-synthesizer';

// Regresión v1.3: la limpieza de espacios del resumen «En 1 minuto» se comía las «s».
test('cleanBriefLine normaliza espacios y conserva todas las letras', () => {
  assert.equal(cleanBriefLine('  Surf peruano  aseguró   cupo masculino\n'), 'Surf peruano aseguró cupo masculino');
  assert.equal(cleanBriefLine('Lucca Mesinas: 13,33 puntos'), 'Lucca Mesinas: 13,33 puntos');
});
