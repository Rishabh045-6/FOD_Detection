import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";

import type { CameraRecord, ModelRecord } from "../types/camera";

interface CameraSetupModalProps {
  open: boolean;
  cameras: CameraRecord[];
  models: ModelRecord[];
  discoveryStatus: string;
  warning: string | null;
  pendingCameraId: string | null;
  onClose: () => void;
  onAdd: (source: string) => Promise<boolean>;
  onModelChange: (cameraId: string, modelId: string | null) => Promise<boolean>;
  onRename: (cameraId: string, name: string | null) => Promise<boolean>;
  onRemove: (cameraId: string) => Promise<boolean>;
}

export function CameraSetupModal({
  open,
  cameras,
  models,
  discoveryStatus,
  warning,
  pendingCameraId,
  onClose,
  onAdd,
  onModelChange,
  onRename,
  onRemove
}: CameraSetupModalProps) {
  const [cameraSource, setCameraSource] = useState("");

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-setup-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <h2 id="camera-setup-title">Camera &amp; model setup</h2>
            <p className="modal-subtitle">
              Discovery: {discoveryStatus.replaceAll("_", " ")}
            </p>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            aria-label="Close camera setup"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        {warning ? <p className="inline-banner inline-banner-warning">{warning}</p> : null}

        <form
          className="camera-add-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (await onAdd(cameraSource.trim())) {
              setCameraSource("");
            }
          }}
        >
          <input
            type="text"
            required
            placeholder="0, /dev/video0, or rtsp://host/stream"
            aria-label="Camera source"
            value={cameraSource}
            onChange={(event) => setCameraSource(event.target.value)}
          />
          <button
            type="submit"
            disabled={!cameraSource.trim() || pendingCameraId === "new-camera"}
          >
            <Plus size={14} />
            {pendingCameraId === "new-camera" ? "Adding…" : "Add camera"}
          </button>
        </form>

        <div className="camera-setup-list">
          {cameras.map((camera) => (
            <CameraSetupRow
              key={camera.id}
              camera={camera}
              models={models}
              pending={pendingCameraId === camera.id}
              onModelChange={onModelChange}
              onRename={onRename}
              onRemove={onRemove}
            />
          ))}
          {cameras.length === 0 ? (
            <p className="camera-setup-empty">
              No cameras discovered yet. Add a source above or start a publisher.
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function CameraSetupRow({
  camera,
  models,
  pending,
  onModelChange,
  onRename,
  onRemove
}: {
  camera: CameraRecord;
  models: ModelRecord[];
  pending: boolean;
  onModelChange: (cameraId: string, modelId: string | null) => Promise<boolean>;
  onRename: (cameraId: string, name: string | null) => Promise<boolean>;
  onRemove: (cameraId: string) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(camera.display_name);

  async function saveName() {
    if (await onRename(camera.id, name.trim() || null)) {
      setEditing(false);
    }
  }

  return (
    <div className="camera-setup-row">
      <div className="camera-setup-identity">
        {editing ? (
          <div className="camera-name-editor">
            <input
              aria-label={`Rename ${camera.display_name}`}
              value={name}
              maxLength={128}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void saveName();
              }}
            />
            <button type="button" aria-label="Save name" onClick={() => void saveName()}>
              <Check size={14} />
            </button>
            <button
              type="button"
              aria-label="Cancel rename"
              onClick={() => {
                setName(camera.display_name);
                setEditing(false);
              }}
            >
              <X size={14} />
            </button>
          </div>
        ) : (
          <div className="camera-setup-name">
            <strong>{camera.display_name}</strong>
            <button
              type="button"
              aria-label={`Rename ${camera.display_name}`}
              onClick={() => {
                setName(camera.display_name);
                setEditing(true);
              }}
            >
              <Pencil size={12} />
            </button>
          </div>
        )}
        <span className="camera-setup-meta">
          {camera.hostname} · {camera.stream_status}
        </span>
      </div>

      <div className="camera-setup-model">
        <select
          aria-label={`Model for ${camera.display_name}`}
          value={camera.selected_model_id ?? ""}
          disabled={pending}
          onChange={(event) => void onModelChange(camera.id, event.target.value || null)}
        >
          <option value="">Preview only</option>
          {models.map((model) => (
            <option value={model.id} key={model.id}>
              {model.display_name}
            </option>
          ))}
        </select>
      </div>

      <button
        type="button"
        className="camera-remove-btn"
        title="Remove camera"
        aria-label={`Remove ${camera.display_name}`}
        disabled={pending}
        onClick={() => void onRemove(camera.id)}
      >
        <Trash2 size={14} />
      </button>
    </div>
  );
}
