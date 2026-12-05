export interface DetectionSummary {
  id: string;
  className: string;
  confidence: number;
  status: "ACTIVE" | "ACKNOWLEDGED";
}

export interface DetectionRecordItem {
  id: string;
  timestamp: string;
  camera_id: string | null;
  camera_name: string | null;
  class_name: string;
  confidence: number;
  status: "ACTIVE" | "ACKNOWLEDGED" | string;
  evidence_url: string;
}

export interface DetectionListResponse {
  items: DetectionRecordItem[];
  total: number;
  limit: number;
  offset: number;
}
