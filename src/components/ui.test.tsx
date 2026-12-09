import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Button, Modal, StatusBadge } from './ui';

describe('shared accessibility components', () => {
  it('renders button content and accessible names', () => {
    render(<Button variant="secondary">استيراد CSV</Button>);
    expect(screen.getByRole('button', { name: 'استيراد CSV' })).toBeInTheDocument();
  });

  it('labels the modal, manages keyboard focus, closes on Escape and restores focus', () => {
    const opener = document.createElement('button');
    opener.textContent = 'فتح النافذة';
    document.body.append(opener);
    opener.focus();
    const onClose = vi.fn();

    const { unmount } = render(
      <Modal title="سجل محلي" subtitle="وصف النافذة" onClose={onClose}>
        <button type="button">الإجراء الأول</button>
        <button type="button">الإجراء الأخير</button>
      </Modal>,
    );

    const dialog = screen.getByRole('dialog', { name: 'سجل محلي' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleDescription('وصف النافذة');
    expect(screen.getByRole('button', { name: 'إغلاق' })).toHaveFocus();

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(screen.getByRole('button', { name: 'الإجراء الأخير' })).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();

    unmount();
    expect(opener).toHaveFocus();
    opener.remove();
  });

  it('renders a textual status label with its semantic tone', () => {
    render(<StatusBadge tone="warning" label="غير محسوم" />);
    expect(screen.getByText('غير محسوم')).toBeInTheDocument();
    expect(screen.getByText('غير محسوم').parentElement).toHaveClass('status-badge-warning');
  });
});
