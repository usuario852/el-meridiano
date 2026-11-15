// src/hooks/useEditorialTelemetry.ts
'use client';
import { useCallback, useEffect, useRef } from 'react';
import type { DossierSemaform } from '@/types/meridiano';

const MAX_ACTIVE_SECONDS = 180;
const INTERACTION_GRACE_MS = 45_000;
const COUNTERWEIGHT_MIN_SECONDS = 8;
const MIN_SECONDS_TO_REPORT = 3;
const MIN_IMPRESSION_MS = 1_500;
const INTERACTION_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;
// Pasos finos (cada 5%) para que el criterio "≥ 50% del alto de pantalla" se reevalúe con precisión.
const VISIBILITY_STEPS = Array.from({ length: 21 }, (_, i) => i / 20);

type ThesisKey = 'A' | 'B';
type CardExposure = { visibleMs: number; visibleSince: number | null };

function sendTelemetry(payload: unknown) {
  // String → Content-Type text/plain (CORS-safelisted). El servidor hace JSON.parse(await req.text()).
  const body = JSON.stringify(payload);
  const queued = typeof navigator.sendBeacon === 'function' && navigator.sendBeacon('/api/telemetry', body);
  if (!queued) {
    void fetch('/api/telemetry', { method: 'POST', body, keepalive: true }).catch(() => {});
  }
}

function exposureMs(card: CardExposure | undefined, now: number): number {
  if (!card) return 0;
  return card.visibleMs + (card.visibleSince === null ? 0 : now - card.visibleSince);
}

export function useEditorialTelemetry(activeDossier: DossierSemaform | null) {
  const activeId = activeDossier?.id ?? null;

  // --- Exposición de tarjetas en portada ---
  const exposures = useRef<Map<string, CardExposure>>(new Map());
  const clickedIds = useRef<Set<string>>(new Set());
  const reportedImpressions = useRef<Set<string>>(new Set());
  const pendingTimeToClick = useRef<number | null>(null);

  // --- Estado de la lectura en curso ---
  const activeSeconds = useRef(0);
  const lastInteraction = useRef(0);
  const counterweightVisible = useRef(false);
  const counterweightSeconds = useRef(0);
  const thesisVisible = useRef<Record<ThesisKey, boolean>>({ A: false, B: false });
  const thesisSeconds = useRef<Record<ThesisKey, number>>({ A: 0, B: 0 });
  const outletsOpened = useRef<Set<string>>(new Set());
  const toggledTranslation = useRef(false);

  const registerCardInViewport = useCallback((dossierId: string) => {
    const card = exposures.current.get(dossierId) ?? { visibleMs: 0, visibleSince: null };
    if (card.visibleSince === null) card.visibleSince = performance.now();
    exposures.current.set(dossierId, card);
  }, []);

  const registerCardLeftViewport = useCallback((dossierId: string) => {
    const card = exposures.current.get(dossierId);
    if (!card || card.visibleSince === null) return;
    card.visibleMs += performance.now() - card.visibleSince;
    card.visibleSince = null;
  }, []);

  // Llamar en el onClick / Enter de la tarjeta, ANTES de abrir el Drawer.
  const registerCardClick = useCallback((dossierId: string) => {
    const card = exposures.current.get(dossierId);
    pendingTimeToClick.current = card
      ? Math.max(300, Math.min(60_000, Math.round(exposureMs(card, performance.now()))))
      : null;
    clickedIds.current.add(dossierId);
  }, []);

  // Ref callback para la Cámara 4 (React 19: el ref callback puede devolver cleanup).
  const counterweightRef = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        const rootH = entry.rootBounds?.height ?? window.innerHeight;
        // La Cámara 4 puede medir más de 2 pantallas: también cuenta si ocupa ≥ 50% del alto visible.
        counterweightVisible.current =
          entry.intersectionRatio >= 0.35 || entry.intersectionRect.height >= rootH * 0.5;
      },
      { threshold: VISIBILITY_STEPS }
    );
    io.observe(el);
    return () => { io.disconnect(); counterweightVisible.current = false; };
  }, []);

  // Ref callback por tesis: thesisRef('A') / thesisRef('B').
  const thesisRef = useCallback((key: ThesisKey) => (el: HTMLElement | null) => {
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        const rootH = entry.rootBounds?.height ?? window.innerHeight;
        thesisVisible.current[key] =
          entry.intersectionRatio >= 0.6 || entry.intersectionRect.height >= rootH * 0.5;
      },
      { threshold: VISIBILITY_STEPS }
    );
    io.observe(el);
    return () => { io.disconnect(); thesisVisible.current[key] = false; };
  }, []);

  // --- Ciclo de vida de una lectura (clave: id, no el objeto) ---
  useEffect(() => {
    if (!activeId) return;

    activeSeconds.current = 0;
    counterweightSeconds.current = 0;
    thesisSeconds.current = { A: 0, B: 0 };
    outletsOpened.current = new Set();
    toggledTranslation.current = false;
    lastInteraction.current = performance.now();
    const timeToClickMs = pendingTimeToClick.current;
    pendingTimeToClick.current = null;
    let sent = false;

    const markInteraction = () => { lastInteraction.current = performance.now(); };
    INTERACTION_EVENTS.forEach((e) =>
      document.addEventListener(e, markInteraction, { capture: true, passive: true })
    );

    const interval = window.setInterval(() => {
      const engaged =
        document.visibilityState === 'visible' &&
        (document.hasFocus() || performance.now() - lastInteraction.current < INTERACTION_GRACE_MS);
      if (!engaged || activeSeconds.current >= MAX_ACTIVE_SECONDS) return;
      activeSeconds.current += 1;
      if (counterweightVisible.current) counterweightSeconds.current += 1;
      if (thesisVisible.current.A) thesisSeconds.current.A += 1;
      if (thesisVisible.current.B) thesisSeconds.current.B += 1;
    }, 1000);

    const flush = () => {
      if (sent || activeSeconds.current < MIN_SECONDS_TO_REPORT) return;
      sent = true;
      sendTelemetry({
        eventType: 'OPEN',
        dossierId: activeId,
        timeToClickMs,
        activeDwellSeconds: activeSeconds.current,
        openedBothPerspectives:
          counterweightSeconds.current >= COUNTERWEIGHT_MIN_SECONDS || outletsOpened.current.size >= 2,
        thesisADwellSeconds: thesisSeconds.current.A,
        thesisBDwellSeconds: thesisSeconds.current.B,
        distinctOutletsOpened: outletsOpened.current.size,
        toggledTranslation: toggledTranslation.current,
        deviceType: window.matchMedia('(max-width: 1023px)').matches ? 'mobile' : 'desktop',
      });
    };
    window.addEventListener('pagehide', flush);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('pagehide', flush);
      INTERACTION_EVENTS.forEach((e) =>
        document.removeEventListener(e, markInteraction, { capture: true })
      );
      flush();
    };
  }, [activeId]);

  // --- Impresiones sin clic, en lote, al ocultar la página ---
  useEffect(() => {
    const flushImpressions = () => {
      if (document.visibilityState !== 'hidden') return;
      const now = performance.now();
      const ids = [...exposures.current.entries()]
        .filter(([id, card]) =>
          !clickedIds.current.has(id) &&
          !reportedImpressions.current.has(id) &&
          exposureMs(card, now) >= MIN_IMPRESSION_MS)
        .map(([id]) => id);
      if (ids.length === 0) return;
      ids.forEach((id) => reportedImpressions.current.add(id));
      sendTelemetry({ eventType: 'IMPRESSION_NO_CLICK', dossierIds: ids });
    };
    document.addEventListener('visibilitychange', flushImpressions);
    window.addEventListener('pagehide', flushImpressions);
    return () => {
      document.removeEventListener('visibilitychange', flushImpressions);
      window.removeEventListener('pagehide', flushImpressions);
    };
  }, []);

  return {
    registerCardInViewport,
    registerCardLeftViewport,
    registerCardClick,
    counterweightRef,
    thesisRef,
    markOutletOpened: (outletName: string) => { outletsOpened.current.add(outletName); },
    markTranslationToggled: () => { toggledTranslation.current = true; },
  };
}
