export interface LeaveItem {
  id: string;
  employeeName: string;
  type: string;
  startDate: string;
  endDate: string;
  days: number;
  reason: string | null;
  status: 'draft' | 'pending' | 'approved' | 'rejected' | 'cancelled';
  notes: string | null;
}

const format = (value: string) =>
  new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${value}T00:00:00Z`),
  );

export const period = (item: LeaveItem) =>
  item.startDate === item.endDate
    ? `${format(item.startDate)} (1 hari)`
    : `${format(item.startDate)} sampai ${format(item.endDate)} (${item.days} hari)`;
