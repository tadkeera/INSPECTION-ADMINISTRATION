import { MAX_BACKUP_BYTES } from '../domain/constants';
import { downloadBlob } from './csvExport';
import { exportDatabaseSnapshot, restoreDatabaseSnapshot } from '../db/repository';
import { nowIso } from '../utils/date';

export async function createBackupFile(): Promise<{ filename: string; blob: Blob; recordCount: number }> {
  const snapshot = await exportDatabaseSnapshot();
  const json = JSON.stringify(snapshot, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const recordCount = Object.values(snapshot.tables).reduce((sum, rows) => sum + rows.length, 0);
  return { filename: `med-inspection-backup-${nowIso().slice(0, 10)}.json`, blob, recordCount };
}

export function parseBackupText(text: string): unknown {
  if (new Blob([text]).size > MAX_BACKUP_BYTES) throw new Error('حجم النسخة الاحتياطية يتجاوز الحد المحلي المسموح (50 ميغابايت).');
  try { return JSON.parse(text) as unknown; } catch { throw new Error('ملف النسخة الاحتياطية ليس JSON صالحاً.'); }
}

export async function restoreBackupText(text: string, mode: 'merge' | 'replace') {
  const snapshot = parseBackupText(text);
  return restoreDatabaseSnapshot(snapshot, mode);
}

export function triggerBackupDownload(filename: string, blob: Blob): void {
  downloadBlob(blob, filename);
}
