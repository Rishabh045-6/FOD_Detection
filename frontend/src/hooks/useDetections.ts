import { useCallback, useEffect, useState } from "react";

import { fetchDetections } from "../services/api";
import type { DetectionRecordItem } from "../types/detection";

interface DetectionsState {
  recentDetections: DetectionRecordItem[];
  activeDetections: DetectionRecordItem[];
  totalDetections: number | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

const POLL_MS = 5000;

export function useDetections(
  enabled = true,
  eventTrigger?: string | null
): DetectionsState {
  const [state, setState] = useState<Omit<DetectionsState, "refresh">>({
    recentDetections: [],
    activeDetections: [],
    totalDetections: null,
    loading: true,
    error: null
  });

  const refresh = useCallback(async () => {
    if (!enabled) {
      setState((current) => ({
        ...current,
        loading: false
      }));
      return;
    }
    try {
      const [recent, active] = await Promise.all([
        fetchDetections({ limit: 3 }),
        fetchDetections({ limit: 10, status: "ACTIVE" })
      ]);
      setState({
        recentDetections: recent.items,
        activeDetections: active.items,
        totalDetections: recent.total,
        loading: false,
        error: null
      });
    } catch (error) {
      setState((current) => ({
        ...current,
        loading: false,
        error: error instanceof Error ? error.message : "Detections unavailable"
      }));
    }
  }, [enabled]);

  useEffect(() => {
    void refresh();
    if (!enabled) return;
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [enabled, refresh]);

  useEffect(() => {
    if (eventTrigger && enabled) {
      void refresh();
    }
  }, [eventTrigger, enabled, refresh]);

  return { ...state, refresh };
}
