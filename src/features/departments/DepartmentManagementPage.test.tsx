import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DepartmentManagementPage from './DepartmentManagementPage';
import { createDefaultDepartmentManagementSettings, type DepartmentManagementSettings } from '../../domain/departmentManagement';
import { publishDepartmentManagementSettings } from '../../domain/departmentManagementRegistry';

beforeEach(() => {
  publishDepartmentManagementSettings(createDefaultDepartmentManagementSettings());
});

describe('DepartmentManagementPage', () => {
  it('lists the four fixed department IDs and asks for confirmation before disabling', async () => {
    const user = userEvent.setup();
    const onSaveSettings = vi.fn().mockResolvedValue(undefined);
    render(<DepartmentManagementPage onSaveSettings={onSaveSettings} onCreateTransaction={vi.fn()} notify={vi.fn()} />);

    for (const id of ['medicines', 'medical_supplies', 'raw_materials', 'organizations']) {
      expect(screen.getByText(id)).toBeInTheDocument();
    }
    expect(screen.getAllByText('مفعّل')).toHaveLength(4);

    const medicinesCard = screen.getByText('medicines').closest('article');
    expect(medicinesCard).not.toBeNull();
    await user.click(within(medicinesCard as HTMLElement).getByRole('button', { name: /تعطيل/ }));

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('لن تُحذف البيانات');
    expect(onSaveSettings).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: /تأكيد التعطيل/ }));

    await waitFor(() => expect(onSaveSettings).toHaveBeenCalledTimes(1));
    expect(onSaveSettings.mock.calls[0][0].departments.medicines.enabled).toBe(false);
  });

  it('saves edited labels and descriptions while retaining the permanent identifier', async () => {
    const user = userEvent.setup();
    const onSaveSettings = vi.fn(async (settings: DepartmentManagementSettings) => { publishDepartmentManagementSettings(settings); });
    render(<DepartmentManagementPage onSaveSettings={onSaveSettings} onCreateTransaction={vi.fn()} notify={vi.fn()} />);

    const medicinesCard = screen.getByText('medicines').closest('article') as HTMLElement;
    await user.click(within(medicinesCard).getByRole('button', { name: /تعديل العرض/ }));
    const dialog = screen.getByRole('dialog');
    await user.clear(within(dialog).getByLabelText(/اسم العرض الكامل/));
    await user.type(within(dialog).getByLabelText(/اسم العرض الكامل/), 'الأدوية المحلية');
    await user.clear(within(dialog).getByLabelText(/الاسم المختصر/));
    await user.type(within(dialog).getByLabelText(/الاسم المختصر/), 'دواء');
    await user.clear(within(dialog).getByLabelText(/الوصف/));
    await user.type(within(dialog).getByLabelText(/الوصف/), 'وصف قابل للتعديل');
    await user.click(within(dialog).getByRole('button', { name: /حفظ الإعدادات/ }));

    await waitFor(() => expect(screen.getByRole('heading', { name: 'الأدوية المحلية' })).toBeInTheDocument());
    expect(onSaveSettings).toHaveBeenCalledTimes(1);
    expect(onSaveSettings.mock.calls[0][0].departments.medicines).toMatchObject({
      enabled: true,
      displayName: 'الأدوية المحلية',
      shortName: 'دواء',
      description: 'وصف قابل للتعديل',
    });
    expect(screen.getByText('medicines')).toBeInTheDocument();
  });
});
