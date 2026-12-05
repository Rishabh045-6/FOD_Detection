# `new-ui` Branch Changes & Testing Guide

This document summarizes all frontend and backend changes introduced on the `new-ui` branch of the **FOD Detection** project.

---

## 1. Frontend Redesign (Two-Screen UI)

The previous single-page dashboard has been redesigned into two non-scrollable desktop screens (`100vh` on viewports wider than `960px`, responsive below `960px`) with an off-white surface, dark green accents, crisp typography, and real-time backend bindings.

### Screen 1: Start Page (`frontend/src/components/StartPage.tsx`)
- **Header (`AppHeader.tsx`)**: Camera icon mark, `FOD Detection` title on the left, and live backend connection pill (`System connected`, `Checking system…`, or `System offline`) driven by `GET /api/v1/system/status`.
- **Two-column hero**:
  - Left column: `FOREIGN OBJECT DEBRIS` eyebrow, `"A clearer view of your monitoring area"` headline, `"Monitor camera feeds and detect foreign objects in real time."` description, and dark green **Start Monitoring** CTA button.
  - Right column: Dark forest-green detection preview card labeled `Detection preview`, `SAMPLE FEED`, `CAM 01 / TAXIWAY`, and `Illustrative footage`, displaying the static sample detection preview image (`frontend/src/assets/detection-preview.jpg`) with an example `FOD · 94%` box (clearly marked as sample/illustrative footage).
- **Footer**: `Foreign object debris monitoring`.

### Screen 2: Camera Monitoring Page (`frontend/src/components/MonitoringPage.tsx`)
- **Header & Controls**:
  - `FOD Detection` brand + **Back to start** link.
  - Page title `Camera monitoring` with a live status subtitle reflecting actual backend/camera/detection state.
  - Upper-right status & controls: live connection pill (`System connected` / `Reconnecting events` / `Checking system…` / `System offline`) and **Start detection / Stop detection** button bound to `POST /api/v1/runtime/inference/start` and `/stop`.
  - Removed the manual **Start/Stop cameras** UI button because `start_live_runtime` auto-starts discovered cameras automatically (backend `/runtime/camera/*` endpoints remain intact).
- **Main Left Column**:
  - **Featured camera viewer**: Displays the selected camera's name, hostname, active FOD pill (when detecting), assigned model badge, and live status badge over its annotated MJPEG stream (`CameraFeedView.tsx`), with a smooth transition when switching cameras.
  - **Middle camera zoom & pan (`enableZoom`)**: Supports floating bottom-right zoom controls (`1.0×`–`4.0×`, plus reset), mouse-wheel zoom, double-click `1×`/`2×` toggle, and clamped click-and-drag panning while zoomed in (auto-resets on camera switch).
  - **Selectable camera strip (`Camera feeds`)**: Shows independent feed cards underneath the main viewer. Clicking any card displays it in the main viewer and highlights the selected card in dark green.
  - **Camera & model management (`CameraSetupModal.tsx`)**: Accessible via the **Camera setup** button in the `Camera feeds` header row to add, rename, assign models to, or remove cameras without cluttering the monitoring layout.
- **Right Column**:
  - **Detection metrics**: Displays real `Total detections` and up to the last 3 confirmed FOD detection confidence percentages (`FOD 1`–`FOD 3`) with camera names when available, or `"No detections yet"` when empty.
  - **Alerts**: Combines live `fod.detected` WebSocket events and active `GET /api/v1/detections?status=ACTIVE` records. Shows `"Foreign object detected"`, camera name, timestamp, and an **Acknowledge** button (`POST /api/v1/detections/{id}/acknowledge`), or truthful `All clear` / `Checking alert status…` / `Reconnecting alerts…` / `Alert stream offline` states.

### Automatic FOD Focus, Switching Mode Toggle & Yellow Highlighting (`frontend/src/utils/monitoringLogic.ts`)
- **Top-right `Auto | Manual` toggle**: Allows switching between automatic stabilized FOD focus (`Auto`) and strictly manual camera selection (`Manual`, where clicking a card changes the center view and FOD never auto-switches).
- **Stabilized Auto-switch rules (`evaluateAutoSwitchState`)**:
  - A camera must sustain FOD detection continuously for at least **2.5 seconds** (`AUTO_SWITCH_DETECTION_HOLD_MS = 2500`) before becoming eligible to take the center view.
  - Switching only occurs once the current center camera has had **no FOD detection for at least 5 seconds** (`MIDDLE_CLEAR_HOLD_MS = 5000`).
  - When multiple eligible cameras detect FOD, the one with the **highest FOD confidence** takes the center view (once eligible), and all other FOD-detecting camera cards are highlighted in **yellow** (`camera-thumb-card-secondary-fod` border, background tint, and `FOD · XX%` pill).

---

## 2. Minimal Backend Enhancements

To supply all real-time UI data without invented values and keep the existing runtime intact, the following backward-compatible additions were made:

1. **Camera Attribution on Detections & Alerts**:
   - Added nullable `camera_id` to `DetectionRecord` (`backend/app/storage/models.py`) with a safe SQLite `ALTER TABLE` check in `init_database` (`backend/app/storage/database.py`).
   - Added `camera_id` and `camera_name` to `DetectionSummaryResponse` / `DetectionDetailResponse` (`backend/app/schemas/detection.py`, `backend/app/api/routes/detections.py`), `FodDetectedData` (`backend/app/api/websocket/events.py`), and `AlertManager.create_fod_alert` (`backend/app/alerts/alert_manager.py`).
2. **Detection Count & Filtering**:
   - Added `DetectionRepository.count_detections` (`backend/app/storage/repositories/detection_repository.py`) and `total` on `DetectionListResponse` (`GET /api/v1/detections`).
3. **Confirmed Detection Wiring**:
   - Added an `on_confirmed_detections` hook to `RoundRobinInferenceEngine` (`backend/app/inference/round_robin_engine.py`) and incremented `PerformanceMonitor.record_confirmed_detection()`.
   - Wired `RuntimeController._handle_confirmed_detections` (`backend/app/core/lifecycle.py`) and `app.state.event_loop` (`backend/app/main.py`) to save evidence snapshots, persist `DetectionRecord` rows with `camera_id`, and broadcast `fod.detected` events over `/api/v1/ws/events`.
4. **Live Per-Camera FOD Confidence**:
   - Added `active_fod_by_camera: dict[str, float]` to `SystemStatusResponse` (`backend/app/schemas/system.py`, `backend/app/api/routes/system.py`) computed from each running camera's latest inference result.
5. **Default Model `model_2` Assignment**:
   - Added `default_model_id: str = "model_2"` to `Settings` (`backend/app/core/config.py`).
   - Updated `CameraRepository.upsert_discovered` & `create_manual` (`backend/app/storage/repositories/camera_repository.py`), `MediaMtxDiscoveryService._reconcile` (`backend/app/camera/discovery.py`), and `create_camera` (`backend/app/api/routes/cameras.py`) so newly discovered or manually added cameras automatically default to `model_2` when `model_2.engine` is ready in `ModelCatalog`, while preserving any operator model changes across reconnects.

---

## 3. Changed & Added Files

- **Frontend**:
  - Added: `frontend/src/assets/detection-preview.jpg`, `frontend/src/components/AppHeader.tsx`, `StartPage.tsx`, `MonitoringPage.tsx`, `CameraFeedView.tsx`, `CameraSetupModal.tsx`, `frontend/src/utils/monitoringLogic.ts`, `frontend/tests/monitoringLogic.test.ts`
  - Modified: `frontend/index.html`, `frontend/src/App.tsx`, `frontend/src/styles.css`, `frontend/src/services/api.ts`, `frontend/src/hooks/useDetections.ts`, `frontend/src/hooks/useDetectionSocket.ts`, `frontend/src/types/alert.ts`, `frontend/src/types/detection.ts`, `frontend/src/types/system.ts`
- **Backend**:
  - Added: `backend/tests/unit/test_fod_metrics_wiring.py`
  - Modified: `backend/app/main.py`, `backend/app/core/config.py`, `backend/app/core/lifecycle.py`, `backend/app/camera/discovery.py`, `backend/app/inference/round_robin_engine.py`, `backend/app/alerts/alert_manager.py`, `backend/app/api/routes/cameras.py`, `backend/app/api/routes/detections.py`, `backend/app/api/routes/system.py`, `backend/app/api/websocket/events.py`, `backend/app/schemas/detection.py`, `backend/app/schemas/system.py`, `backend/app/storage/database.py`, `backend/app/storage/models.py`, `backend/app/storage/repositories/camera_repository.py`, `backend/app/storage/repositories/detection_repository.py`

---

## 4. Verification & Testing Required on Target Hardware

### Checks Run in Development Environment
- `cd frontend && npm run typecheck`: passed (`tsc -b`)
- `cd frontend && npm run build`: passed (`vite build`)
- `cd frontend && node --test tests/monitoringLogic.test.ts`: 8/8 passed
- `python -m pytest -q backend/tests/unit backend/tests/regression`: 98/98 passed
- ASGI endpoint smoke checks (`httpx.AsyncClient` with `httpx.ASGITransport`): verified `/api/v1/system/status`, `/api/v1/detections`, `/api/v1/detections/{id}/acknowledge`, `/api/v1/cameras`, and `/api/v1/cameras/{id}/model`

### Testing Still Required on Target Deployment Machine
- Run full backend integration tests (`backend/tests/integration`) inside a matching virtual environment built from `backend/requirements.txt` (in the local dev environment, `backend/.venv` had no test dependencies and system Python had a `starlette==0.36.3` / `httpx==0.28.1` `TestClient` mismatch).
- Verify live end-to-end camera discovery, `model_2` default loading, **Start/Stop detection**, MJPEG annotated bounding boxes, smooth multi-camera FOD auto-focus + yellow highlighting, real detection metrics, and WebSocket alert acknowledgement with live cameras and TensorRT `.engine` models.
