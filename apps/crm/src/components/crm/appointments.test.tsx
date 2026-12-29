// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Appointment } from '@/hooks/use-appointments';

const insert = vi.fn((_row: Record<string, unknown>) => ({ select: () => ({ single: async () => ({ data: { id: 'new' }, error: null }) }) }));
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => ({ timeZone: 'America/Chicago', profile: { id: 'me' }, can: () => true }) }));
vi.mock('@/hooks/use-data', () => ({ useTeam: () => ({ data: [] }) }));
vi.mock('@/lib/supabase', () => {
  const none: Record<string, unknown> = { then: (ok: (v: unknown) => void) => ok({ data: [], error: null }) };
  for (const k of ['select', 'is', 'or', 'eq', 'not', 'lt', 'gt', 'order', 'limit', 'neq']) none[k] = () => none;
  return { supabase: { from: () => ({ ...none, insert }) }, unwrap: (r: { data: unknown }) => r.data };
});

const { AppointmentBlock, AppointmentChip } = await import('./appointments');
const { AppointmentFormDialog } = await import('./appointment-form-dialog');

const appt = (title: string | null) => ({
  id: 'a', title, type: 'website_demo', status: 'confirmed', starts_at: '2027-01-12T22:45:00Z', ends_at: '2027-01-12T23:15:00Z',
  lead: { id: 'l', first_name: 'Jane', last_name: 'Smith' }, customer: null,
}) as unknown as Appointment;
const slot = (c: HTMLElement, name: string) => c.querySelector(`[data-slot=${name}]`)?.textContent;

afterEach(cleanup);

describe('titles on the calendar', () => {
  it('keeps the title and the time apart in the month view', () => {
    const { container } = render(<AppointmentChip a={appt('Pricing call')} />);
    expect(slot(container, 'title')).toBe('Pricing call');
    expect(slot(container, 'time')).toMatch(/^4:45\sPM$/);
  });
  it('shows the default title, without a time, when it is blank', () => {
    const { container } = render(<AppointmentChip a={appt(null)} />);
    expect(slot(container, 'title')).toBe('Website Demo - Jane Smith');
  });
  it('shows no time in a day or week block, only to screen readers', () => {
    const { container } = render(<AppointmentBlock a={appt('Pricing call')} />);
    expect(slot(container, 'title')).toBe('Pricing call');
    container.querySelectorAll('.sr-only').forEach((e) => e.remove());
    expect(container.textContent).toBe('Pricing callJane Smith');
  });
});

describe('meeting form', () => {
  const close = vi.fn();
  const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
  const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });
  beforeEach(() => {
    insert.mockClear(); close.mockClear();
    render(<QueryClientProvider client={new QueryClient()}>
      <AppointmentFormDialog open onOpenChange={close} defaults={{ start: '2027-01-12T23:45', link: { kind: 'lead', id: 'l', label: 'Jane Smith' } }} />
    </QueryClientProvider>);
  });
  const duration = () => document.querySelector('[data-slot=duration]')?.textContent;

  it('starts at 30 minutes, also across midnight', () => {
    expect([field('End date').value, field('End time').value, duration()]).toEqual(['2027-01-13', '00:15', '30 min']);
  });
  it('saves a typed title exactly, without the time', async () => {
    type('Title', 'Pricing call');
    type('Start time', '16:45');
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(insert).toHaveBeenCalled());
    expect(insert.mock.calls[0][0]).toMatchObject({ title: 'Pricing call', starts_at: '2027-01-12T22:45:00.000Z', ends_at: '2027-01-12T23:15:00.000Z' });
  });
  it('saves a blank title as blank', async () => {
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(insert).toHaveBeenCalled());
    expect(insert.mock.calls[0][0]).toMatchObject({ title: null });
  });
  it('refuses an end before the start', () => {
    type('End date', '2027-01-12');
    expect(screen.getByRole('alert').textContent).toBe('The end must be after the start');
    expect((screen.getByText('Save') as HTMLButtonElement).disabled).toBe(true);
  });
  it('keeps the length when the start moves, and refuses a skipped time', () => {
    type('End time', '00:45');
    expect(duration()).toBe('1 hr');
    type('Start date', '2027-03-13');
    expect([field('End date').value, field('End time').value]).toEqual(['2027-03-14', '00:45']);
    type('Start date', '2027-03-14');
    type('Start time', '02:30');
    expect(screen.getByRole('alert').textContent).toContain('does not exist');
    type('Start time', '03:30');
    expect(duration()).toBe('1 hr');
  });
  it('asks before closing only when something changed', () => {
    fireEvent.click(screen.getByText('Close'));
    expect(close).toHaveBeenCalledTimes(1);
    type('Title', 'x');
    fireEvent.click(screen.getByText('Close'));
    expect(close).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Discard changes'));
    expect(close).toHaveBeenCalledTimes(2);
  });
});
