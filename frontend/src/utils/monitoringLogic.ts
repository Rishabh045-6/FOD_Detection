import type { CameraRecord, ModelRecord } from "../types/camera";
import type { SystemStatusState } from "../types/system";

export type BadgeTone = "healthy" | "warning" | "danger" | "neutral";

export interface StatusBadgeInfo {
  label: string;
  tone: BadgeTone;
}

export type CameraCardHighlight =
  | "featured-fod"
  | "featured"
  | "secondary-fod"
  | "normal";

export interface ActiveAlertSummary {
  detectionId: string;
  className: string;
  confidence: number;
  timestamp: string;
  cameraId: string | null;
  cameraName: string | null;
}

export function deriveActiveFodByCamera(
  activeFodFromStatus: Record<string, number> | undefined,
  activeAlerts: ActiveAlertSummary[]
): Record<string, number> {
  const merged: Record<string, number> = {};
  if (activeFodFromStatus) {
    for (const [cameraId, confidence] of Object.entries(activeFodFromStatus)) {
      if (Number.isFinite(confidence) && confidence >= 0) {
        merged[cameraId] = confidence;
      }
    }
  }
  for (const alert of activeAlerts) {
    if (!alert.cameraId) continue;
    const prev = merged[alert.cameraId];
    if (prev === undefined || alert.confidence > prev) {
      merged[alert.cameraId] = alert.confidence;
    }
  }
  return merged;
}

export function pickHighestConfidenceFodCameraId(
  cameras: Pick<CameraRecord, "id">[],
  fodConfidenceByCamera: Record<string, number>
): string | null {
  let bestCameraId: string | null = null;
  let bestConfidence = -1;
  for (const camera of cameras) {
    const confidence = fodConfidenceByCamera[camera.id];
    if (confidence !== undefined && confidence > bestConfidence) {
      bestConfidence = confidence;
      bestCameraId = camera.id;
    }
  }
  return bestCameraId;
}

export const AUTO_SWITCH_DETECTION_HOLD_MS = 2500;
export const MIDDLE_CLEAR_HOLD_MS = 5000;

export interface AutoSwitchTrackerState {
  featuredCameraId: string | null;
  fodFirstSeenAt: Record<string, number>;
  middleNoDetectionSince: number | null;
}

export function evaluateAutoSwitchState(params: {
  state: AutoSwitchTrackerState;
  cameras: Pick<CameraRecord, "id">[];
  fodConfidenceByCamera: Record<string, number>;
  autoSwitchEnabled: boolean;
  now: number;
  detectionHoldMs?: number;
  middleClearHoldMs?: number;
}): AutoSwitchTrackerState {
  const {
    state,
    cameras,
    fodConfidenceByCamera,
    autoSwitchEnabled,
    now,
    detectionHoldMs = AUTO_SWITCH_DETECTION_HOLD_MS,
    middleClearHoldMs = MIDDLE_CLEAR_HOLD_MS
  } = params;

  if (cameras.length === 0) {
    return {
      featuredCameraId: null,
      fodFirstSeenAt: {},
      middleNoDetectionSince: null
    };
  }

  const hasCamera = (id: string | null) =>
    id !== null && cameras.some((camera) => camera.id === id);

  const currentFeatured = hasCamera(state.featuredCameraId)
    ? state.featuredCameraId!
    : cameras[0].id;

  const nextFodFirstSeenAt: Record<string, number> = {};
  for (const camera of cameras) {
    if (fodConfidenceByCamera[camera.id] !== undefined) {
      nextFodFirstSeenAt[camera.id] = state.fodFirstSeenAt[camera.id] ?? now;
    }
  }

  const currentHasDetection = fodConfidenceByCamera[currentFeatured] !== undefined;
  const middleNoDetectionSince = currentHasDetection
    ? null
    : hasCamera(state.featuredCameraId)
      ? (state.middleNoDetectionSince ?? now)
      : now;

  if (!autoSwitchEnabled || middleNoDetectionSince === null) {
    return {
      featuredCameraId: currentFeatured,
      fodFirstSeenAt: nextFodFirstSeenAt,
      middleNoDetectionSince
    };
  }

  if (now - middleNoDetectionSince < middleClearHoldMs) {
    return {
      featuredCameraId: currentFeatured,
      fodFirstSeenAt: nextFodFirstSeenAt,
      middleNoDetectionSince
    };
  }

  let bestCandidateId: string | null = null;
  let bestConfidence = -1;
  for (const camera of cameras) {
    if (camera.id === currentFeatured) continue;
    const confidence = fodConfidenceByCamera[camera.id];
    const firstSeen = nextFodFirstSeenAt[camera.id];
    if (
      confidence !== undefined &&
      firstSeen !== undefined &&
      now - firstSeen >= detectionHoldMs &&
      confidence > bestConfidence
    ) {
      bestConfidence = confidence;
      bestCandidateId = camera.id;
    }
  }

  if (bestCandidateId !== null) {
    return {
      featuredCameraId: bestCandidateId,
      fodFirstSeenAt: nextFodFirstSeenAt,
      middleNoDetectionSince: null
    };
  }

  return {
    featuredCameraId: currentFeatured,
    fodFirstSeenAt: nextFodFirstSeenAt,
    middleNoDetectionSince
  };
}

export function resolveFeaturedCameraId(params: {
  cameras: Pick<CameraRecord, "id">[];
  fodConfidenceByCamera: Record<string, number>;
  manualCameraId: string | null;
  manualOverride: boolean;
}): string | null {
  const { cameras, fodConfidenceByCamera, manualCameraId, manualOverride } = params;
  if (cameras.length === 0) return null;

  const hasCamera = (id: string | null) =>
    id !== null && cameras.some((camera) => camera.id === id);

  if (manualOverride && hasCamera(manualCameraId)) {
    return manualCameraId;
  }

  const highestFodCameraId = pickHighestConfidenceFodCameraId(cameras, fodConfidenceByCamera);
  if (highestFodCameraId !== null) {
    return highestFodCameraId;
  }

  if (hasCamera(manualCameraId)) {
    return manualCameraId;
  }

  return cameras[0].id;
}

export function getCameraCardHighlight(
  cameraId: string,
  featuredCameraId: string | null,
  fodConfidenceByCamera: Record<string, number>
): CameraCardHighlight {
  const hasFod = fodConfidenceByCamera[cameraId] !== undefined;
  if (cameraId === featuredCameraId) {
    return hasFod ? "featured-fod" : "featured";
  }
  if (hasFod) {
    return "secondary-fod";
  }
  return "normal";
}

export function getConnectionBadgeState(
  status: Pick<SystemStatusState, "data" | "loading" | "error">,
  socketConnected?: boolean
): StatusBadgeInfo {
  if (status.loading && !status.data && !status.error) {
    return { label: "Checking system…", tone: "neutral" };
  }
  if (status.error || !status.data || status.data.backend_status !== "online") {
    return { label: "System offline", tone: "danger" };
  }
  if (socketConnected === false) {
    return { label: "Reconnecting events", tone: "warning" };
  }
  return { label: "System connected", tone: "healthy" };
}

export function getCameraStatusBadge(
  cameraStatus: string | undefined,
  backendOnline: boolean
): StatusBadgeInfo {
  if (!backendOnline) {
    return { label: "Offline", tone: "danger" };
  }
  switch (cameraStatus) {
    case "online":
      return { label: "Live", tone: "healthy" };
    case "opening":
      return { label: "Connecting", tone: "warning" };
    case "degraded":
      return { label: "Degraded", tone: "warning" };
    case "stopped":
      return { label: "Stopped", tone: "neutral" };
    case "offline":
      return { label: "Offline", tone: "danger" };
    default:
      return { label: "Unavailable", tone: "neutral" };
  }
}

export function isCameraStreamingStatus(cameraStatus: string | undefined): boolean {
  return (
    cameraStatus === "online" ||
    cameraStatus === "opening" ||
    cameraStatus === "degraded"
  );
}

export function resolveModelLabel(
  selectedModelId: string | null,
  models: Pick<ModelRecord, "id" | "display_name">[]
): string {
  if (!selectedModelId) return "Preview only";
  const match = models.find((model) => model.id === selectedModelId);
  return match ? match.display_name : selectedModelId;
}

export function formatShortCameraCode(camera: Pick<CameraRecord, "id">, index: number): string {
  const numericMatch = /(\d+)$/.exec(camera.id);
  if (numericMatch) {
    return `CAM ${numericMatch[1].padStart(2, "0")}`;
  }
  return `CAM ${String(index + 1).padStart(2, "0")}`;
}

export function formatConfidencePercent(confidence: number): string {
  return `${Math.round(confidence * 100)}%`;
}

export const ZOOM_MIN = 1;
export const ZOOM_MAX = 4;
export const ZOOM_STEP = 0.5;

export function clampZoomLevel(zoom: number): number {
  if (!Number.isFinite(zoom)) return ZOOM_MIN;
  const clamped = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));
  return Math.round(clamped * 100) / 100;
}

export function clampPanOffset(
  pan: { x: number; y: number },
  zoom: number,
  viewport: { width: number; height: number }
): { x: number; y: number } {
  if (zoom <= ZOOM_MIN || viewport.width <= 0 || viewport.height <= 0) {
    return { x: 0, y: 0 };
  }
  const maxX = (viewport.width * (zoom - 1)) / 2;
  const maxY = (viewport.height * (zoom - 1)) / 2;
  return {
    x: Math.min(maxX, Math.max(-maxX, pan.x)),
    y: Math.min(maxY, Math.max(-maxY, pan.y))
  };
}
