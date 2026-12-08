import { describe, expect, it } from 'vitest';
import { createEmptyAggregate, createEmptyItem } from '../../domain/createAggregate';
import { DEPARTMENTS } from '../../domain/departments';

describe('department workflow context', () => {
  it('keeps the three warehouse contexts distinct', () => {
    expect(DEPARTMENTS.medicines.warehouseContext).toBe('licensed_importer_warehouse');
    expect(DEPARTMENTS.raw_materials.warehouseContext).toBe('factory_quarantine_warehouse');
    expect(DEPARTMENTS.organizations.warehouseContext).toBe('humanitarian_organization_warehouse');
  });

  it('uses the selected department context in a fresh aggregate', () => {
    expect(createEmptyAggregate('raw_materials').warehouseInspection.context).toBe('factory_quarantine_warehouse');
    expect(createEmptyAggregate('organizations').warehouseInspection.context).toBe('humanitarian_organization_warehouse');
    expect(createEmptyAggregate('medical_supplies').warehouseInspection.context).toBe('licensed_importer_warehouse');
    expect(createEmptyItem('ship-1').totalQty).toBe(0);
  });
});
