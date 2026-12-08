export function makeId(prefix = 'id'): string {
  const uuid = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}-${uuid}`;
}

export function makeLocalReference(prefix = 'LOCAL'): string {
  const date = new Date();
  const year = date.getFullYear();
  return `${prefix}-${year}-${makeId('ref').slice(-8).toUpperCase()}`;
}
