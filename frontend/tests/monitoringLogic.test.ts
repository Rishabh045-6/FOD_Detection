import assert from "node:assert/strict";
import test from "node:test";

import {
  AUTO_SWITCH_DETECTION_HOLD_MS,
  MIDDLE_CLEAR_HOLD_MS,
  clampPanOffset,
  clampZoomLevel,
  deriveActiveFodByCamera,
  evaluateAutoSwitchState,
  getCameraCardHighlight,
  getCameraStatusBadge,
  getConnectionBadgeState,
  resolveFeaturedCameraId,
  resolveModelLabel
} from "../src/utils/monitoringLogic.ts";

const CAMERAS = [{ id: "camera_1" }, { id: "camera_2" }, { id: "camera_3" }];

test("single camera detecting FOD takes the center featured slot", () => {
  const fodMap = deriveActiveFodByCamera({ camera_2: 0.91 }, []);

  const featured = resolveFeaturedCameraId({
    cameras: CAMERAS,
    fodConfidenceByCamera: fodMap,
    manualCameraId: "camera_1",
    manualOverride: false
  });

  assert.equal(featured, "camera_2");
  assert.equal(getCameraCardHighlight("camera_2", featured, fodMap), "featured-fod");
  assert.equal(getCameraCardHighlight("camera_1", featured, fodMap), "normal");
  assert.equal(getCameraCardHighlight("camera_3", featured, fodMap), "normal");
});

test("multiple cameras detecting FOD place highest confidence in center and highlight others in yellow", () => {
  const fodMap = deriveActiveFodByCamera(
    { camera_1: 0.84, camera_3: 0.95 },
    [
      {
        detectionId: "DET-1",
        className: "FOD",
        confidence: 0.88,
        timestamp: "2026-12-05T12:00:00Z",
        cameraId: "camera_2",
        cameraName: "Camera 2"
      }
    ]
  );

  const featured = resolveFeaturedCameraId({
    cameras: CAMERAS,
    fodConfidenceByCamera: fodMap,
    manualCameraId: "camera_1",
    manualOverride: false
  });

  assert.equal(featured, "camera_3");
  assert.equal(getCameraCardHighlight("camera_3", featured, fodMap), "featured-fod");
  assert.equal(getCameraCardHighlight("camera_1", featured, fodMap), "secondary-fod");
  assert.equal(getCameraCardHighlight("camera_2", featured, fodMap), "secondary-fod");
});

test("manual override allows inspecting a selected camera card", () => {
  const fodMap = { camera_1: 0.94, camera_2: 0.87 };

  const featured = resolveFeaturedCameraId({
    cameras: CAMERAS,
    fodConfidenceByCamera: fodMap,
    manualCameraId: "camera_3",
    manualOverride: true
  });

  assert.equal(featured, "camera_3");
  assert.equal(getCameraCardHighlight("camera_3", featured, fodMap), "featured");
  assert.equal(getCameraCardHighlight("camera_1", featured, fodMap), "secondary-fod");
  assert.equal(getCameraCardHighlight("camera_2", featured, fodMap), "secondary-fod");
});

test("connection badge never reports System connected when offline or checking", () => {
  assert.deepEqual(
    getConnectionBadgeState({ data: null, loading: true, error: null }),
    { label: "Checking system…", tone: "neutral" }
  );
  assert.deepEqual(
    getConnectionBadgeState({
      data: null,
      loading: false,
      error: "Backend unavailable"
    }),
    { label: "System offline", tone: "danger" }
  );
  assert.deepEqual(
    getConnectionBadgeState(
      {
        data: { backend_status: "online" } as never,
        loading: false,
        error: null
      },
      false
    ),
    { label: "Reconnecting events", tone: "warning" }
  );
  assert.deepEqual(
    getConnectionBadgeState(
      {
        data: { backend_status: "online" } as never,
        loading: false,
        error: null
      },
      true
    ),
    { label: "System connected", tone: "healthy" }
  );
});

test("camera status badge and model label formatting reflect real state", () => {
  assert.deepEqual(getCameraStatusBadge("online", true), {
    label: "Live",
    tone: "healthy"
  });
  assert.deepEqual(getCameraStatusBadge("online", false), {
    label: "Offline",
    tone: "danger"
  });
  assert.deepEqual(getCameraStatusBadge("stopped", true), {
    label: "Stopped",
    tone: "neutral"
  });
  assert.equal(
    resolveModelLabel("model_1", [{ id: "model_1", display_name: "Model 01" }]),
    "Model 01"
  );
  assert.equal(resolveModelLabel(null, []), "Preview only");
});

test("zoom level and pan offsets clamp cleanly within viewport bounds", () => {
  assert.equal(clampZoomLevel(0.25), 1);
  assert.equal(clampZoomLevel(2.5), 2.5);
  assert.equal(clampZoomLevel(8), 4);

  assert.deepEqual(
    clampPanOffset({ x: 120, y: -80 }, 1, { width: 800, height: 450 }),
    { x: 0, y: 0 }
  );
  assert.deepEqual(
    clampPanOffset({ x: 600, y: -500 }, 2, { width: 800, height: 400 }),
    { x: 400, y: -200 }
  );
});

test("auto-switch waits for sustained detection and long middle idle period", () => {
  let state = evaluateAutoSwitchState({
    state: { featuredCameraId: null, fodFirstSeenAt: {}, middleNoDetectionSince: null },
    cameras: CAMERAS,
    fodConfidenceByCamera: {},
    autoSwitchEnabled: true,
    now: 0
  });
  assert.equal(state.featuredCameraId, "camera_1");

  // Middle camera stays clear past MIDDLE_CLEAR_HOLD_MS; camera_2 starts detecting at t=6000
  state = evaluateAutoSwitchState({
    state,
    cameras: CAMERAS,
    fodConfidenceByCamera: { camera_2: 0.91 },
    autoSwitchEnabled: true,
    now: 6000
  });
  // Not 2.5s yet -> stay on camera_1
  assert.equal(state.featuredCameraId, "camera_1");

  state = evaluateAutoSwitchState({
    state,
    cameras: CAMERAS,
    fodConfidenceByCamera: { camera_2: 0.91 },
    autoSwitchEnabled: true,
    now: 6000 + AUTO_SWITCH_DETECTION_HOLD_MS - 100
  });
  assert.equal(state.featuredCameraId, "camera_1");

  // Reaches 2.5s continuous detection on camera_2 while camera_1 has been clear >= 5s -> switches!
  state = evaluateAutoSwitchState({
    state,
    cameras: CAMERAS,
    fodConfidenceByCamera: { camera_2: 0.91 },
    autoSwitchEnabled: true,
    now: 6000 + AUTO_SWITCH_DETECTION_HOLD_MS
  });
  assert.equal(state.featuredCameraId, "camera_2");

  // While camera_2 is actively detecting, camera_3 (even higher confidence) must NOT steal middle
  state = evaluateAutoSwitchState({
    state,
    cameras: CAMERAS,
    fodConfidenceByCamera: { camera_2: 0.85, camera_3: 0.98 },
    autoSwitchEnabled: true,
    now: 15000
  });
  assert.equal(state.featuredCameraId, "camera_2");

  // camera_2 clears at t=20000; camera_3 has been detecting since t=15000 (>= 2.5s),
  // but camera_2 has not been clear for 5s yet -> stays on camera_2 until t=25000.
  state = evaluateAutoSwitchState({
    state,
    cameras: CAMERAS,
    fodConfidenceByCamera: { camera_3: 0.98 },
    autoSwitchEnabled: true,
    now: 20000
  });
  assert.equal(state.featuredCameraId, "camera_2");

  state = evaluateAutoSwitchState({
    state,
    cameras: CAMERAS,
    fodConfidenceByCamera: { camera_3: 0.98 },
    autoSwitchEnabled: true,
    now: 24000
  });
  assert.equal(state.featuredCameraId, "camera_2");

  state = evaluateAutoSwitchState({
    state,
    cameras: CAMERAS,
    fodConfidenceByCamera: { camera_3: 0.98 },
    autoSwitchEnabled: true,
    now: 20000 + MIDDLE_CLEAR_HOLD_MS
  });
  assert.equal(state.featuredCameraId, "camera_3");
});

test("manual mode prevents automatic center switching", () => {
  const initial = {
    featuredCameraId: "camera_1",
    fodFirstSeenAt: { camera_2: 0 },
    middleNoDetectionSince: 0
  };

  const next = evaluateAutoSwitchState({
    state: initial,
    cameras: CAMERAS,
    fodConfidenceByCamera: { camera_2: 0.96 },
    autoSwitchEnabled: false,
    now: 20000
  });

  assert.equal(next.featuredCameraId, "camera_1");
});
