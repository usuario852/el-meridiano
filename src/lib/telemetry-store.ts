import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { HeadlineCognitiveFormat } from '@/types/meridiano';
import type { AxisTag, TelemetryEvent } from '@/lib/algorithm-engine';

/** Lectura y escritura de user_telemetry / user_cognitive_state (solo con service role). */

interface TelemetryRow {
  event_type: TelemetryEvent['eventType'];
  dossier_id: string | null;
  created_at: string;
  category: string;
  tags: string[];
  headline_format: string;
  time_to_click_ms: number | null;
  active_dwell_seconds: number;
  explicit_vote: number;
  counterweight_type: string | null;
  ideological_axis_tag: string | null;
  thesis_a_dwell_seconds: number;
  thesis_b_dwell_seconds: number;
  distinct_outlets_opened: number;
  temporal_horizon: number | null;
  opened_both_perspectives: boolean;
}

export const DEFAULT_FORMAT_WEIGHTS: Record<HeadlineCognitiveFormat, number> = { DATA_DRIVEN: 0.34, CONFLICT_DRIVEN: 0.33, STRATEGIC_ACTOR: 0.33 };

export async function loadTelemetryEvents(client: SupabaseClient, userPinHash: string, sinceIso: string): Promise<TelemetryEvent[]> {
  const { data, error } = await client
    .from('user_telemetry')
    .select(
      'event_type, dossier_id, created_at, category, tags, headline_format, time_to_click_ms, active_dwell_seconds, explicit_vote, counterweight_type, ideological_axis_tag, thesis_a_dwell_seconds, thesis_b_dwell_seconds, distinct_outlets_opened, temporal_horizon, opened_both_perspectives',
    )
    .eq('user_pin_hash', userPinHash)
    .gte('created_at', sinceIso)
    .order('created_at', { ascending: false })
    .limit(1000);
  if (error) throw new Error(`Supabase user_telemetry: ${error.message}`);
  return ((data ?? []) as TelemetryRow[]).map((r) => ({
    eventType: r.event_type,
    dossierId: r.dossier_id,
    createdAt: r.created_at,
    category: r.category,
    tags: r.tags ?? [],
    headlineFormat: r.headline_format,
    timeToClickMs: r.time_to_click_ms,
    activeDwellSeconds: r.active_dwell_seconds,
    explicitVote: (r.explicit_vote as -1 | 0 | 1) ?? 0,
    counterweightType: (r.counterweight_type as TelemetryEvent['counterweightType']) ?? null,
    ideologicalAxisTag: (r.ideological_axis_tag as AxisTag | null) ?? null,
    thesisADwellSeconds: r.thesis_a_dwell_seconds,
    thesisBDwellSeconds: r.thesis_b_dwell_seconds,
    distinctOutletsOpened: r.distinct_outlets_opened,
    temporalHorizon: r.temporal_horizon == null ? null : Number(r.temporal_horizon),
    openedBothPerspectives: r.opened_both_perspectives,
  }));
}

export interface CognitiveState {
  isDayOneCalibrated: boolean;
  formatWeights: Record<HeadlineCognitiveFormat, number>;
}

export async function loadCognitiveState(client: SupabaseClient, userPinHash: string): Promise<CognitiveState> {
  const { data, error } = await client
    .from('user_cognitive_state')
    .select('is_day_one_calibrated, format_weights')
    .eq('user_pin_hash', userPinHash)
    .maybeSingle();
  if (error) throw new Error(`Supabase user_cognitive_state: ${error.message}`);
  return {
    isDayOneCalibrated: Boolean(data?.is_day_one_calibrated),
    formatWeights: (data?.format_weights as Record<HeadlineCognitiveFormat, number>) ?? DEFAULT_FORMAT_WEIGHTS,
  };
}

export async function saveCognitiveState(client: SupabaseClient, userPinHash: string, fields: Record<string, unknown>): Promise<void> {
  const { error } = await client
    .from('user_cognitive_state')
    .upsert({ user_pin_hash: userPinHash, ...fields, updated_at: new Date().toISOString() }, { onConflict: 'user_pin_hash' });
  if (error) throw new Error(`Supabase user_cognitive_state: ${error.message}`);
}
