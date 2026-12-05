import {
  AlertTriangle,
  Camera,
  Check,
  Pause,
  Play,
  SlidersHorizontal
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { useCameras } from "../hooks/useCameras";
import { useDetections } from "../hooks/useDetections";
import { useDetectionSocket } from "../hooks/useDetectionSocket";
import {
  acknowledgeDetection,
  addCamera,
  assignCameraModel,
  forgetCamera,
  renameCamera,
  startInference,
  stopInference
} from "../services/api";
import type { SystemStatusState } from "../types/system";
import {
  type ActiveAlertSummary,
  type AutoSwitchTrackerState,
  deriveActiveFodByCamera,
  evaluateAutoSwitchState,
  formatConfidencePercent,
  formatShortCameraCode,
  getCameraCardHighlight,
  getCameraStatusBadge,
  getConnectionBadgeState,
  resolveModelLabel
} from "../utils/monitoringLogic";
import { AppHeader } from "./AppHeader";
import { CameraFeedView } from "./CameraFeedView";
import { CameraSetupModal } from "./CameraSetupModal";

type RuntimeCommand = "inference";

interface MonitoringPageProps {
  status: SystemStatusState;
  onBackToStart: () => void;
}

export function MonitoringPage({ status, onBackToStart }: MonitoringPageProps) {
  const registry = useCameras();
  const data = status.data;
  const backendOnline =
    !status.error && !status.loading && data?.backend_status === "online";

  const detectionSocket = useDetectionSocket(backendOnline);
  const detectionTrigger =
    detectionSocket.latestEvent?.type === "fod.detected" ||
    detectionSocket.latestEvent?.type === "fod.acknowledged"
      ? detectionSocket.latestEvent.timestamp
      : null;
  const detections = useDetections(backendOnline, detectionTrigger);

  const [autoSwitchEnabled, setAutoSwitchEnabled] = useState(true);
  const [switchState, setSwitchState] = useState<AutoSwitchTrackerState>({
    featuredCameraId: null,
    fodFirstSeenAt: {},
    middleNoDetectionSince: null
  });
  const [setupOpen, setSetupOpen] = useState(false);

  const [acknowledging, setAcknowledging] = useState(false);
  const [acknowledgeError, setAcknowledgeError] = useState<string | null>(null);
  const [commandPending, setCommandPending] = useState<RuntimeCommand | null>(null);
  const [commandError, setCommandError] = useState<string | null>(null);
  const [pendingCameraId, setPendingCameraId] = useState<string | null>(null);

  const cameraStatus = data?.camera_status;
  const cameraActive =
    cameraStatus === "online" ||
    cameraStatus === "opening" ||
    cameraStatus === "degraded";
  const inferenceStatus = data?.inference_status;
  const inferenceRunning =
    inferenceStatus === "running" || inferenceStatus === "starting";

  useEffect(() => {
    if (detectionSocket.latestEvent?.type.startsWith("camera.")) {
      void registry.refresh();
      void status.refresh();
    }
  }, [detectionSocket.latestEvent?.timestamp]);

  const cameraNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const camera of registry.cameras) {
      map[camera.id] = camera.display_name;
    }
    return map;
  }, [registry.cameras]);

  // Merge WebSocket unacknowledged alerts with active detections persisted in the DB.
  const activeAlertSummaries = useMemo<ActiveAlertSummary[]>(() => {
    const seenIds = new Set<string>();
    const combined: ActiveAlertSummary[] = [];

    for (const event of detectionSocket.activeAlerts) {
      if (seenIds.has(event.data.detection_id)) continue;
      seenIds.add(event.data.detection_id);
      const camId = event.data.camera_id ?? null;
      combined.push({
        detectionId: event.data.detection_id,
        className: event.data.class_name,
        confidence: event.data.confidence,
        timestamp: event.timestamp,
        cameraId: camId,
        cameraName:
          event.data.camera_name ?? (camId ? cameraNameById[camId] ?? camId : null)
      });
    }

    for (const item of detections.activeDetections) {
      if (seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      combined.push({
        detectionId: item.id,
        className: item.class_name,
        confidence: item.confidence,
        timestamp: item.timestamp,
        cameraId: item.camera_id,
        cameraName:
          item.camera_name ??
          (item.camera_id ? cameraNameById[item.camera_id] ?? item.camera_id : null)
      });
    }

    return combined;
  }, [detectionSocket.activeAlerts, detections.activeDetections, cameraNameById]);

  const fodConfidenceByCamera = useMemo(
    () => deriveActiveFodByCamera(data?.active_fod_by_camera, activeAlertSummaries),
    [data?.active_fod_by_camera, activeAlertSummaries]
  );

  useEffect(() => {
    setSwitchState((current) =>
      evaluateAutoSwitchState({
        state: current,
        cameras: registry.cameras,
        fodConfidenceByCamera,
        autoSwitchEnabled,
        now: Date.now()
      })
    );
  }, [registry.cameras, fodConfidenceByCamera, autoSwitchEnabled]);

  const hasAnyFod = Object.keys(fodConfidenceByCamera).length > 0;
  useEffect(() => {
    if (!autoSwitchEnabled || !hasAnyFod || registry.cameras.length === 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setSwitchState((current) =>
        evaluateAutoSwitchState({
          state: current,
          cameras: registry.cameras,
          fodConfidenceByCamera,
          autoSwitchEnabled,
          now: Date.now()
        })
      );
    }, 250);
    return () => window.clearInterval(timer);
  }, [autoSwitchEnabled, hasAnyFod, registry.cameras, fodConfidenceByCamera]);

  const featuredCameraId =
    switchState.featuredCameraId &&
    registry.cameras.some((camera) => camera.id === switchState.featuredCameraId)
      ? switchState.featuredCameraId
      : (registry.cameras[0]?.id ?? null);

  const featuredIndex = registry.cameras.findIndex(
    (camera) => camera.id === featuredCameraId
  );
  const featuredCamera =
    featuredIndex >= 0 ? registry.cameras[featuredIndex] : null;

  const featuredCameraStatus = featuredCamera
    ? data?.camera_statuses?.[featuredCamera.id] ?? featuredCamera.stream_status
    : undefined;
  const featuredStatusBadge = getCameraStatusBadge(
    featuredCameraStatus,
    backendOnline
  );
  const featuredFodConfidence = featuredCamera
    ? fodConfidenceByCamera[featuredCamera.id]
    : undefined;

  const connectionBadge = getConnectionBadgeState(
    status,
    backendOnline ? detectionSocket.connected : undefined
  );

  const totalDetectionsDisplay = useMemo(() => {
    if (!backendOnline && detections.totalDetections === null && !data) {
      return null;
    }
    const dbTotal = detections.totalDetections ?? 0;
    const runtimeTotal = data?.total_confirmed_detections ?? 0;
    return Math.max(dbTotal, runtimeTotal);
  }, [backendOnline, detections.totalDetections, data]);

  const recentThree = detections.recentDetections.slice(0, 3);
  const currentAlert = activeAlertSummaries[0] ?? null;

  let subtitleText = "Connecting to monitoring backend…";
  if (!status.loading && status.error) {
    subtitleText = "Backend unavailable — retrying connection";
  } else if (backendOnline) {
    if (registry.cameras.length === 0) {
      subtitleText = "No cameras discovered yet";
    } else {
      const feedLabel = `${registry.cameras.length} independent ${
        registry.cameras.length === 1 ? "feed" : "feeds"
      }`;
      if (inferenceRunning) {
        subtitleText = `${feedLabel} · Real-time detection active`;
      } else if (cameraActive) {
        subtitleText = `${feedLabel} · Live camera preview`;
      } else {
        subtitleText = `${feedLabel} · Cameras stopped`;
      }
    }
  }

  async function updateCamera(cameraId: string, action: () => Promise<unknown>) {
    setPendingCameraId(cameraId);
    setCommandError(null);
    try {
      await action();
      await Promise.all([registry.refresh(), status.refresh()]);
      return true;
    } catch (error) {
      setCommandError(
        error instanceof Error ? error.message : "Camera update failed"
      );
      await registry.refresh();
      return false;
    } finally {
      setPendingCameraId(null);
    }
  }

  async function handleAcknowledge(detectionId: string) {
    setAcknowledging(true);
    setAcknowledgeError(null);
    try {
      await acknowledgeDetection(detectionId);
      detectionSocket.clearLatestAlert(detectionId);
      await detections.refresh();
    } catch (error) {
      setAcknowledgeError(
        error instanceof Error ? error.message : "Acknowledge request failed"
      );
    } finally {
      setAcknowledging(false);
    }
  }

  async function handleRuntimeCommand(
    command: RuntimeCommand,
    action: () => Promise<unknown>
  ) {
    setCommandPending(command);
    setCommandError(null);
    try {
      await action();
      await status.refresh();
    } catch (error) {
      setCommandError(
        error instanceof Error ? error.message : "Runtime command failed"
      );
      await status.refresh();
    } finally {
      setCommandPending(null);
    }
  }

  function handleSelectCamera(cameraId: string) {
    setSwitchState((current) => ({
      ...current,
      featuredCameraId: cameraId,
      middleNoDetectionSince:
        fodConfidenceByCamera[cameraId] !== undefined ? null : Date.now()
    }));
  }

  return (
    <div className="monitoring-page">
      <AppHeader onBackToStart={onBackToStart} />

      <main className="monitoring-container">
        <section className="monitoring-titlebar" aria-label="Monitoring controls">
          <div>
            <h1 className="monitoring-title">Camera monitoring</h1>
            <p className="monitoring-subtitle">{subtitleText}</p>
          </div>

          <div className="monitoring-controls">
            <span className={`status-pill status-pill-${connectionBadge.tone}`}>
              <span className="status-pill-dot" aria-hidden="true" />
              {connectionBadge.label}
            </span>

            <div
              className="switch-mode-toggle"
              role="group"
              aria-label="Center camera switching mode"
              title="Auto switches after 2.5s detection once center is clear for 5s; Manual locks switching to card clicks"
            >
              <button
                type="button"
                className={`switch-mode-option ${autoSwitchEnabled ? "is-active" : ""}`}
                aria-pressed={autoSwitchEnabled}
                onClick={() => setAutoSwitchEnabled(true)}
              >
                Auto
              </button>
              <button
                type="button"
                className={`switch-mode-option ${!autoSwitchEnabled ? "is-active" : ""}`}
                aria-pressed={!autoSwitchEnabled}
                onClick={() => setAutoSwitchEnabled(false)}
              >
                Manual
              </button>
            </div>

            <button
              type="button"
              className={`control-button ${inferenceRunning ? "control-button-secondary" : "control-button-primary"}`}
              disabled={
                !backendOnline ||
                commandPending !== null ||
                (!inferenceRunning && cameraStatus !== "online")
              }
              onClick={() =>
                void handleRuntimeCommand(
                  "inference",
                  inferenceRunning ? stopInference : startInference
                )
              }
            >
              {inferenceRunning ? <Pause size={14} /> : <Play size={14} />}
              {commandPending === "inference"
                ? "Updating…"
                : inferenceRunning
                  ? "Stop detection"
                  : "Start detection"}
            </button>
          </div>
        </section>

        {commandError ? (
          <p className="inline-banner inline-banner-warning">{commandError}</p>
        ) : null}
        {!commandError &&
        (registry.warning || (backendOnline && registry.error)) ? (
          <p className="inline-banner inline-banner-warning">
            {registry.warning ?? registry.error}
          </p>
        ) : null}

        <section className="monitoring-grid">
          <div className="monitoring-primary-column">
            <article className="featured-camera-card" aria-label="Selected camera feed">
              {featuredCamera ? (
                <>
                  <div className="featured-camera-header">
                    <div className="featured-camera-identity">
                      <Camera size={16} />
                      <strong>{featuredCamera.display_name}</strong>
                      <span className="featured-camera-sep">/</span>
                      <span className="featured-camera-host">
                        {featuredCamera.hostname}
                      </span>
                    </div>

                    <div className="featured-camera-badges">
                      {featuredFodConfidence !== undefined ? (
                        <span className="fod-live-pill">
                          FOD · {formatConfidencePercent(featuredFodConfidence)}
                        </span>
                      ) : null}
                      <span className="model-chip">
                        {resolveModelLabel(
                          featuredCamera.selected_model_id,
                          registry.models
                        )}
                      </span>
                      <span
                        className={`status-pill status-pill-${featuredStatusBadge.tone}`}
                      >
                        <span className="status-pill-dot" aria-hidden="true" />
                        {featuredStatusBadge.label}
                      </span>
                    </div>
                  </div>

                  <div
                    key={featuredCamera.id}
                    className="featured-camera-viewport featured-feed-transition"
                  >
                    <CameraFeedView
                      cameraId={featuredCamera.id}
                      displayName={featuredCamera.display_name}
                      cameraStatus={featuredCameraStatus}
                      backendOnline={backendOnline}
                      shortCode={formatShortCameraCode(featuredCamera, featuredIndex)}
                      enableZoom
                    />
                  </div>
                </>
              ) : (
                <div className="featured-camera-empty">
                  <Camera size={32} />
                  <strong>
                    {registry.loading
                      ? "Loading cameras…"
                      : !backendOnline
                        ? "Backend offline"
                        : "No cameras discovered"}
                  </strong>
                  <span>
                    {!backendOnline
                      ? "Waiting for the FOD Detection backend to come online."
                      : "Add a camera in Camera setup or connect a publisher."}
                  </span>
                </div>
              )}
            </article>

            <section className="camera-strip-section" aria-label="Camera feeds">
              <div className="camera-strip-header">
                <h2>Camera feeds</h2>
                <div className="camera-strip-meta">
                  <span>
                    {registry.cameras.length}{" "}
                    {registry.cameras.length === 1
                      ? "independent feed"
                      : "independent feeds"}
                  </span>
                  <button
                    type="button"
                    className="setup-trigger-button"
                    onClick={() => setSetupOpen(true)}
                  >
                    <SlidersHorizontal size={13} />
                    Camera setup
                  </button>
                </div>
              </div>

              {registry.cameras.length > 0 ? (
                <div className="camera-thumb-grid">
                  {registry.cameras.map((camera, index) => {
                    const camStatus =
                      data?.camera_statuses?.[camera.id] ?? camera.stream_status;
                    const badge = getCameraStatusBadge(camStatus, backendOnline);
                    const highlight = getCameraCardHighlight(
                      camera.id,
                      featuredCameraId,
                      fodConfidenceByCamera
                    );
                    const fodConfidence = fodConfidenceByCamera[camera.id];
                    const modelLabel = resolveModelLabel(
                      camera.selected_model_id,
                      registry.models
                    );

                    return (
                      <button
                        key={camera.id}
                        type="button"
                        className={`camera-thumb-card camera-thumb-card-${highlight}`}
                        aria-pressed={camera.id === featuredCameraId}
                        onClick={() => handleSelectCamera(camera.id)}
                      >
                        <div className="camera-thumb-media">
                          <CameraFeedView
                            cameraId={camera.id}
                            displayName={camera.display_name}
                            cameraStatus={camStatus}
                            backendOnline={backendOnline}
                            compact
                          />
                          {fodConfidence !== undefined ? (
                            <span
                              className={`thumb-fod-badge ${
                                highlight === "secondary-fod"
                                  ? "thumb-fod-badge-yellow"
                                  : "thumb-fod-badge-active"
                              }`}
                            >
                              FOD · {formatConfidencePercent(fodConfidence)}
                            </span>
                          ) : null}
                        </div>

                        <div className="camera-thumb-footer">
                          <div className="camera-thumb-copy">
                            <strong>{camera.display_name}</strong>
                            <span>
                              {camera.selected_model_id
                                ? `${camera.hostname} · ${modelLabel}`
                                : camera.hostname}
                            </span>
                          </div>
                          <span
                            className={`status-pill status-pill-${badge.tone}`}
                          >
                            <span
                              className="status-pill-dot"
                              aria-hidden="true"
                            />
                            {badge.label}
                          </span>
                        </div>

                        <span className="sr-only">
                          Select {camera.display_name} (
                          {formatShortCameraCode(camera, index)})
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="camera-strip-empty">
                  {registry.loading
                    ? "Checking registered cameras…"
                    : "No camera feeds registered."}
                </div>
              )}
            </section>
          </div>

          <aside className="monitoring-side-column" aria-label="Metrics and alerts">
            <section className="side-card metrics-card">
              <h2 className="side-card-title">Detection metrics</h2>

              <div className="metrics-total-row">
                <span className="metrics-total-label">Total detections</span>
                <strong className="metrics-total-value">
                  {totalDetectionsDisplay !== null ? totalDetectionsDisplay : "—"}
                </strong>
              </div>

              <div className="metrics-divider" />

              <h3 className="metrics-subheading">Recent detection confidence</h3>

              {detections.loading && recentThree.length === 0 && backendOnline ? (
                <p className="metrics-empty">Loading detections…</p>
              ) : detections.error && recentThree.length === 0 ? (
                <p className="metrics-empty metrics-error">
                  Unable to load detections
                </p>
              ) : recentThree.length === 0 ? (
                <p className="metrics-empty">No detections yet</p>
              ) : (
                <ul className="metrics-confidence-list">
                  {recentThree.map((item, idx) => {
                    const camLabel =
                      item.camera_name ??
                      (item.camera_id
                        ? cameraNameById[item.camera_id] ?? item.camera_id
                        : null);
                    return (
                      <li key={item.id} className="metrics-confidence-row">
                        <div className="metrics-confidence-left">
                          <strong>FOD {idx + 1}</strong>
                          {camLabel ? <span>{camLabel}</span> : null}
                        </div>
                        <span className="metrics-confidence-value">
                          {formatConfidencePercent(item.confidence)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="side-card alerts-card">
              <div className="alerts-card-header">
                <h2 className="side-card-title">Alerts</h2>
              </div>

              {status.loading && !data ? (
                <div className="alert-status-box alert-status-neutral">
                  <strong>Checking alert status…</strong>
                  <p>Connecting to monitoring service.</p>
                </div>
              ) : !backendOnline ? (
                <div className="alert-status-box alert-status-warning">
                  <strong>Alert stream offline</strong>
                  <p>Backend connection is unavailable.</p>
                </div>
              ) : currentAlert ? (
                <div className="active-alert-box">
                  <div className="active-alert-header">
                    <AlertTriangle size={16} />
                    <strong>Foreign object detected</strong>
                  </div>
                  <p className="active-alert-meta">
                    {currentAlert.cameraName ? `${currentAlert.cameraName} · ` : ""}
                    {new Date(currentAlert.timestamp).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                      hour12: false
                    })}
                  </p>
                  {acknowledgeError ? (
                    <p className="active-alert-error">{acknowledgeError}</p>
                  ) : null}
                  <button
                    type="button"
                    className="acknowledge-button"
                    disabled={acknowledging}
                    onClick={() => void handleAcknowledge(currentAlert.detectionId)}
                  >
                    <Check size={15} />
                    {acknowledging ? "Acknowledging…" : "Acknowledge"}
                  </button>
                </div>
              ) : !detectionSocket.connected ? (
                <div className="alert-status-box alert-status-warning">
                  <strong>Reconnecting alerts…</strong>
                  <p>Live WebSocket event stream is reconnecting.</p>
                </div>
              ) : (
                <div className="alert-status-box alert-status-clear">
                  <strong>All clear</strong>
                  <p>No active unacknowledged FOD alerts.</p>
                </div>
              )}
            </section>
          </aside>
        </section>
      </main>

      <CameraSetupModal
        open={setupOpen}
        cameras={registry.cameras}
        models={registry.models}
        discoveryStatus={registry.discoveryStatus}
        warning={registry.warning ?? registry.error}
        pendingCameraId={pendingCameraId}
        onClose={() => setSetupOpen(false)}
        onAdd={(source) => updateCamera("new-camera", () => addCamera(source))}
        onModelChange={(cameraId, modelId) =>
          updateCamera(cameraId, () => assignCameraModel(cameraId, modelId))
        }
        onRename={(cameraId, name) =>
          updateCamera(cameraId, () => renameCamera(cameraId, name))
        }
        onRemove={(cameraId) =>
          updateCamera(cameraId, () => forgetCamera(cameraId))
        }
      />
    </div>
  );
}
