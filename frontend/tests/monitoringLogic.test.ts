import assert from "node:assert/strict";
import test from "node:test";

import {
  clampPanOffset,
  clampZoomLevel,
  deriveActiveFodByCamera,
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
