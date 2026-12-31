import assert from 'node:assert/strict';
import { it } from 'node:test';
import { editionHealth } from '@/lib/edition-health';

const at = (lima: string) => new Date(`2026-12-31T${lima}:00-05:00`);
const edition = { lastEditionDate: '2026-12-31', lastPulseHourLima: '11:02', updatedAt: at('11:02').toISOString(), noteCount: 200, masterNoteCount: 180 };

it('edición de hoy con pulsos recientes: al día', () => assert.equal(editionHealth(edition, at('12:00')).ok, true));
it('antes de las 07:00 vale la edición de ayer', () => assert.equal(editionHealth({ ...edition, lastEditionDate: '2026-12-30' }, at('06:30')).ok, true));
it('después de las 07:00, la de ayer es una falla', () => assert.match(editionHealth({ ...edition, lastEditionDate: '2026-12-30' }, at('07:01')).reason!, /última edición/));
it('solo con notas de pulsos falta la Maestra', () => assert.match(editionHealth({ ...edition, masterNoteCount: 0 }, at('08:00')).reason!, /Maestra/));
it('un pulso detenido se nota en el día, no de madrugada', () => {
  assert.equal(editionHealth(edition, at('15:00')).ok, false);
  assert.equal(editionHealth(edition, at('23:30')).ok, true);
});
