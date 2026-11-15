import { NextResponse } from 'next/server';
import type { HeadlineCognitiveFormat } from '@/types/meridiano';
import { CALIBRATION_BLOCKS } from '@/config/calibration';
import { createSupabaseServiceClient } from '@/lib/supabase-server';
import { currentUserPinHash } from '@/lib/session';
import { saveCognitiveState } from '@/lib/telemetry-store';

const FORMATS: HeadlineCognitiveFormat[] = ['DATA_DRIVEN', 'CONFLICT_DRIVEN', 'STRATEGIC_ACTOR'];

/**
 * Calibración del Día 1 (MD #4 §5, ERRATA v1.1): cada bloque de Prioridad Alta genera un evento VOTE (+1)
 * sintético sobre sus etiquetas, fechado ahora (decae con λ como cualquier evento). El formato elegido
 * inicializa format_weights en {elegido: 0.50, otros: 0.25}. Las coordenadas no se calibran.
 */
export async function POST(req: Request) {
  const userPinHash = await currentUserPinHash();
  if (!userPinHash) return NextResponse.json({ error: 'Sin sesión de PIN' }, { status: 401 });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Calibración no disponible: falta SUPABASE_SERVICE_ROLE_KEY.' }, { status: 503 });
  }
  const body = (await req.json().catch(() => ({}))) as { highPriorityBlockIds?: unknown; preferredFormat?: unknown };
  const ids = new Set(Array.isArray(body.highPriorityBlockIds) ? body.highPriorityBlockIds.filter((v): v is string => typeof v === 'string') : []);
  const format = FORMATS.includes(body.preferredFormat as HeadlineCognitiveFormat) ? (body.preferredFormat as HeadlineCognitiveFormat) : null;
  if (!format) return NextResponse.json({ error: 'Elige un formato de titular' }, { status: 400 });

  const blocks = CALIBRATION_BLOCKS.filter((b) => ids.has(b.id));
  const supabase = createSupabaseServiceClient();
  if (blocks.length) {
    const { error } = await supabase.from('user_telemetry').insert(
      blocks.map((b) => ({
        user_pin_hash: userPinHash,
        dossier_id: null,
        event_type: 'VOTE',
        category: b.category,
        geography: 'AMBOS',
        tags: b.tags,
        headline_format: format,
        time_to_click_ms: null,
        explicit_vote: 1,
        device_type: 'desktop',
      })),
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  await saveCognitiveState(supabase, userPinHash, {
    is_day_one_calibrated: true,
    topic_weights: Object.fromEntries(CALIBRATION_BLOCKS.map((b) => [b.id, ids.has(b.id) ? 'ALTA' : 'NORMAL'])),
    format_weights: Object.fromEntries(FORMATS.map((f) => [f, f === format ? 0.5 : 0.25])),
  });
  return NextResponse.json({ calibrated: true });
}
