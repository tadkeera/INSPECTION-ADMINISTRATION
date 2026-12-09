import { useSyncExternalStore } from 'react';
import {
  getCurrentDepartmentManagementSettings,
  subscribeToDepartmentManagementSettings,
} from '../../domain/departmentManagementRegistry';

export function useDepartmentSettings() {
  return useSyncExternalStore(
    subscribeToDepartmentManagementSettings,
    getCurrentDepartmentManagementSettings,
    getCurrentDepartmentManagementSettings,
  );
}
