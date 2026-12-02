export type MediaAssetDTO = {
  id: string;
  filename: string;
  mimeType: string;
  kind: "IMAGE" | "VIDEO";
  status: "PENDING" | "READY" | "FAILED";
  sizeBytes: number;
  createdAt: string;
};

type Row = {
  id: string;
  filename: string;
  mimeType: string;
  kind: "IMAGE" | "VIDEO";
  status: "PENDING" | "READY" | "FAILED";
  sizeBytes: bigint;
  createdAt: Date;
};

/** BigInt is not JSON-serialisable; sizes up to 2^53 bytes (8 PB) convert losslessly. */
export function toMediaDTO(row: Row): MediaAssetDTO {
  return {
    id: row.id,
    filename: row.filename,
    mimeType: row.mimeType,
    kind: row.kind,
    status: row.status,
    sizeBytes: Number(row.sizeBytes),
    createdAt: row.createdAt.toISOString(),
  };
}
