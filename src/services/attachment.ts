import { MAX_ATTACHMENT_BYTES } from '../domain/constants';
import type { ShippingDocument } from '../domain/types';
import { makeId } from '../utils/id';
import { nowIso } from '../utils/date';

export function createShippingDocument(shipmentId: string, file: File): ShippingDocument {
  if (file.size > MAX_ATTACHMENT_BYTES) throw new Error('الحد الأقصى لحجم المرفق الواحد 5 ميغابايت.');
  if (file.size === 0) throw new Error('الملف فارغ.');
  return {
    id: makeId('document'),
    shipmentId,
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
    sizeBytes: file.size,
    addedAt: nowIso(),
    blob: file,
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} بايت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} كيلوبايت`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} ميغابايت`;
}
