from datetime import UTC, datetime
from types import SimpleNamespace
import threading
import time

import numpy as np
import pytest
from starlette.requests import Request

from app.alerts.alert_manager import AlertManager
from app.api.routes.system import build_system_status_response
from app.api.websocket.connection_manager import WebSocketConnectionManager
from app.camera.discovery import MediaMtxDiscoveryService
from app.camera.frame_buffer import LatestFrameBuffer
from app.camera.types import FramePacket
from app.core.config import Settings
from app.core.lifecycle import RuntimeStatuses
from app.detection.temporal_validator import TemporalValidationConfig, TemporalValidator
from app.detection.types import BoundingBox, Detection
from app.inference.annotated_frame_store import LatestAnnotatedFrameStore
from app.inference.model_catalog import ModelCatalog
from app.inference.postprocessor import PostProcessor
from app.inference.round_robin_engine import CameraInferenceResult, RoundRobinInferenceEngine
from app.inference.types import RawDetection
from app.monitoring.performance_monitor import PerformanceMonitor
from app.storage import (
    EvidenceStore,
    create_database_engine,
    create_session_factory,
    init_database,
)
from app.storage.repositories.camera_repository import CameraRepository
from app.storage.repositories.detection_repository import DetectionRepository


class RecordingWebSocketManager(WebSocketConnectionManager):
    def __init__(self) -> None:
        super().__init__()
        self.events = []

    async def broadcast(self, event):
        self.events.append(event)


class SingleDetectionAdapter:
    def __init__(self) -> None:
        self.called = threading.Event()

    def load(self) -> None:
        pass

    def warmup(self) -> None:
        pass

    def predict(self, frame: np.ndarray) -> list[RawDetection]:
        self.called.set()
        return [RawDetection(class_id=0, class_name="FOD", confidence=0.94, x1=2, y1=2, x2=12, y2=12)]

    def close(self) -> None:
        pass


def test_detection_repository_stores_camera_id_and_counts_records(tmp_path) -> None:
    engine = create_database_engine(f"sqlite:///{tmp_path / 'fod-test.db'}")
    init_database(engine)
    session = create_session_factory(engine)()
    repository = DetectionRepository(session)
    detection = Detection(0, "FOD", 0.94, BoundingBox(1, 2, 20, 30))

    created = repository.create_detection(
        detection_id="DET-20260707-000001",
        event_timestamp=datetime(2026, 7, 7, 9, 0, tzinfo=UTC),
        detection=detection,
        evidence_path="2026/07/07/DET-20260707-000001.jpg",
        camera_id="camera_1",
    )

    assert created.camera_id == "camera_1"
    assert repository.count_detections() == 1
    assert repository.count_detections(status="ACTIVE") == 1
    assert repository.count_detections(status="ACKNOWLEDGED") == 0
    session.close()


@pytest.mark.anyio
async def test_alert_manager_persists_and_broadcasts_camera_metadata(tmp_path) -> None:
    engine = create_database_engine(f"sqlite:///{tmp_path / 'fod-test.db'}")
    init_database(engine)
    session = create_session_factory(engine)()
    repository = DetectionRepository(session)
    evidence_store = EvidenceStore(tmp_path / "evidence")
    websocket_manager = RecordingWebSocketManager()
    manager = AlertManager(repository, evidence_store, websocket_manager)
    detection = Detection(0, "FOD", 0.92, BoundingBox(2, 4, 16, 18))

    await manager.create_fod_alert(
        "DET-20260707-000002",
        detection,
        np.full((24, 32, 3), 80, dtype=np.uint8),
        datetime(2026, 7, 7, 9, 1, tzinfo=UTC),
        camera_id="camera_2",
        camera_name="Camera 2",
    )

    record = repository.get_detection("DET-20260707-000002")
    assert record is not None
    assert record.camera_id == "camera_2"
    assert websocket_manager.events[0].data["camera_id"] == "camera_2"
    assert websocket_manager.events[0].data["camera_name"] == "Camera 2"
    session.close()


def test_round_robin_engine_invokes_confirmed_detection_callback() -> None:
    buffer = LatestFrameBuffer()
    store = LatestAnnotatedFrameStore()
    adapter = SingleDetectionAdapter()
    monitor = PerformanceMonitor()
    received: list[tuple[str, float]] = []

    engine = RoundRobinInferenceEngine(
        frame_buffers={"camera_1": buffer},
        model_adapters={"camera_1": adapter},
        annotated_frame_stores={"camera_1": store},
        postprocessor=PostProcessor(confidence_threshold=0.1),
        performance_monitor=monitor,
        temporal_validators={
            "camera_1": TemporalValidator(TemporalValidationConfig(enabled=False))
        },
        on_confirmed_detections=lambda cam_id, dets, frame, ts: received.extend(
            (cam_id, d.confidence) for d in dets
        ),
    )

    buffer.publish(
        FramePacket(
            sequence_id=1,
            captured_at=datetime.now(UTC),
            frame=np.zeros((20, 20, 3), dtype=np.uint8),
            camera_id="camera_1",
        )
    )
    engine.start()
    deadline = time.monotonic() + 1.0
    while time.monotonic() < deadline and not received:
        time.sleep(0.01)
    engine.stop()

    assert received == [("camera_1", 0.94)]
    assert monitor.snapshot().confirmed_detection_count == 1


def test_system_status_reports_active_fod_by_camera() -> None:
    monitor = PerformanceMonitor()
    fake_controller = SimpleNamespace(
        get_statuses=lambda: RuntimeStatuses(
            camera_status="online",
            model_status="loaded",
            inference_status="running",
            camera_statuses={"camera_1": "online", "camera_2": "online"},
            model_statuses={"camera_1": "loaded", "camera_2": "loaded"},
        )
    )
    fake_engine = SimpleNamespace(
        active_camera_id="camera_1",
        slot_count=4,
        missed_slots=0,
        get_latest_result=lambda cam_id: (
            CameraInferenceResult(
                camera_id="camera_1",
                sequence_id=2,
                detections=[Detection(0, "FOD", 0.91, BoundingBox(1, 1, 10, 10))],
                confirmed_detections=[],
                inference_ms=4.0,
            )
            if cam_id == "camera_1"
            else None
        ),
    )
    fake_app = SimpleNamespace(
        state=SimpleNamespace(
            performance_monitor=monitor,
            runtime_controller=fake_controller,
            inference_engine=fake_engine,
            websocket_manager=SimpleNamespace(connection_count=1),
        )
    )
    request = Request({"type": "http", "app": fake_app, "headers": []})

    response = build_system_status_response(request)

    assert response.active_fod_by_camera == {"camera_1": 0.91}


@pytest.mark.anyio
async def test_discovered_camera_defaults_to_model_2_and_preserves_user_override(
    tmp_path,
) -> None:
    engine = create_database_engine(f"sqlite:///{tmp_path / 'fod-test.db'}")
    init_database(engine)
    session_factory = create_session_factory(engine)
    model_dir = tmp_path / "weights"
    model_dir.mkdir()
    (model_dir / "model_1.engine").touch()
    (model_dir / "model_2.engine").touch()
    added_calls: list[tuple[str, str, str | None]] = []
    fake_controller = SimpleNamespace(
        add_camera=lambda cam_id, path, model_id=None: added_calls.append(
            (cam_id, path, model_id)
        ),
        set_camera_online=lambda cam_id, online: None,
    )
    fake_app = SimpleNamespace(
        state=SimpleNamespace(
            settings=Settings(),
            session_factory=session_factory,
            model_catalog=ModelCatalog(model_dir),
            websocket_manager=RecordingWebSocketManager(),
            runtime_controller=fake_controller,
        )
    )
    discovery = MediaMtxDiscoveryService(fake_app)
    paths_payload = {
        "items": [{"name": "raspberrypi1", "ready": True, "tracks": ["H264"]}]
    }
    sessions_payload = {"items": []}

    await discovery._reconcile(paths_payload, sessions_payload)

    with session_factory() as session:
        repo = CameraRepository(session)
        record = repo.get("raspberrypi1")
        assert record is not None
        assert record.selected_model_id == "model_2"
        repo.update_model("raspberrypi1", "model_1")

    await discovery._reconcile(paths_payload, sessions_payload)

    with session_factory() as session:
        record = CameraRepository(session).get("raspberrypi1")
        assert record is not None
        assert record.selected_model_id == "model_1"

    assert added_calls[0] == ("raspberrypi1", "raspberrypi1", "model_2")
    assert added_calls[1] == ("raspberrypi1", "raspberrypi1", "model_1")
    engine.dispose()
