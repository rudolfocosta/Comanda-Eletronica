const TONE: Record<string, string> = {
  aberto: 'border-signal/40 bg-signal-soft text-[#7a5609]',
  em_preparo: 'border-[#b07a1a]/40 bg-[#fbeed3] text-[#7a4d05]',
  pronto: 'border-ok/35 bg-ok-soft text-ok',
  entregue: 'border-line-strong bg-paper text-ink-soft',
  finalizado: 'border-brand/30 bg-brand-soft text-brand-deep',
  cancelado: 'border-alert/30 bg-alert-soft text-alert',
};

export function StatusStamp({ status, label }: { status: string; label: string }) {
  return (
    <span className={`stamp inline-flex items-center border px-2.5 py-1 font-mono text-[10px] font-semibold uppercase ${TONE[status] ?? TONE.entregue}`}>
      {label}
    </span>
  );
}
