export const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function formatCents(cents: number): string {
  return money.format(cents / 100);
}

export function parseMoneyToCents(value: string): number | null {
  const digits = value.replace(/[^\d]/g, '');
  if (!digits) return null;
  const cents = Number(digits);
  return Number.isSafeInteger(cents) ? cents : null;
}

export function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '--:--';
  return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

const STATUS_LABEL: Record<string, string> = {
  aberto: 'Aberto',
  em_preparo: 'Em preparo',
  pronto: 'Pronto',
  entregue: 'Entregue',
  finalizado: 'Finalizado',
  cancelado: 'Cancelado',
};

export function statusLabel(status: string): string {
  return STATUS_LABEL[status] ?? status;
}

const TYPE_LABEL: Record<string, string> = { local: 'Mesa', balcao: 'Balcão', delivery: 'Entrega' };

export function typeLabel(type: string): string {
  return TYPE_LABEL[type] ?? type;
}

const PAYMENT_LABEL: Record<string, string> = { dinheiro: 'Dinheiro', cartao: 'Cartão', pix: 'Pix' };

export function paymentLabel(method: string | null): string {
  return method ? (PAYMENT_LABEL[method] ?? method) : '—';
}

export function orderTitle(order: { type: string; tableNumber: number | null; customerName?: string }): string {
  if (order.type === 'local' && order.tableNumber) return `Mesa ${order.tableNumber}`;
  if (order.customerName) return order.customerName;
  return typeLabel(order.type);
}
