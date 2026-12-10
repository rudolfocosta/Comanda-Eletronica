import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { request, ApiError } from '../lib/api';
import { useResource } from '../lib/useResource';
import { formatCents, parseMoneyToCents } from '../lib/format';
import type { Category, Customer, Order, OrderType, Product } from '../lib/types';
import { PageHeader } from '../components/PageHeader';
import { StateView } from '../components/StateView';
import { Dialog } from '../components/Dialog';

interface Line {
  key: string;
  productId: number;
  name: string;
  priceCents: number;
  quantity: number;
  note: string;
}

const TYPE_OPTIONS: Array<{ value: OrderType; label: string; hint: string }> = [
  { value: 'local', label: 'Mesa', hint: 'Consumo no salão' },
  { value: 'balcao', label: 'Balcão', hint: 'Retirada no caixa' },
  { value: 'delivery', label: 'Entrega', hint: 'Enviar ao endereço' },
];

export function NewOrderPage() {
  const navigate = useNavigate();
  const { data: products, loading, error, reload } = useResource<Product[]>(() => request<Product[]>('/produtos?limit=100'));
  const { data: customers } = useResource<Customer[]>(() => request<Customer[]>('/clientes?limit=100'));
  const { data: categories } = useResource<Category[]>(() => request<Category[]>('/categorias'));
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('todas');
  const [lines, setLines] = useState<Line[]>([]);
  const [type, setType] = useState<OrderType>('local');
  const [tableNumber, setTableNumber] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerComplement, setCustomerComplement] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [deliveryFee, setDeliveryFee] = useState('');
  const [note, setNote] = useState('');
  const [cartOpen, setCartOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [createdId, setCreatedId] = useState<number | null>(null);

  const categoryOptions = useMemo(() => categories ?? [], [categories]);

  const visibleProducts = (products ?? []).filter((product) => {
    const term = search.trim().toLowerCase();
    const matchesTerm = !term || product.name.toLowerCase().includes(term) || product.description.toLowerCase().includes(term);
    const matchesCategory = category === 'todas' || String(product.categoryId ?? '') === category || product.category === category;
    return matchesTerm && matchesCategory;
  });

  const visibleCustomers = (customers ?? []).filter((customer) => {
    const term = customerSearch.trim().toLowerCase();
    return !term || customer.name.toLowerCase().includes(term) || customer.phone.toLowerCase().includes(term);
  });

  const subtotal = lines.reduce((sum, line) => sum + line.priceCents * line.quantity, 0);
  const feeCents = type === 'delivery' ? (parseMoneyToCents(deliveryFee) ?? 0) : 0;
  const total = subtotal + feeCents;
  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0);

  useEffect(() => {
    if (type !== 'delivery') setDeliveryFee('');
  }, [type]);

  function addProduct(product: Product) {
    setLines((current) => {
      const existing = current.find((line) => line.productId === product.id && line.note === '');
      if (existing) return current.map((line) => (line === existing ? { ...line, quantity: Math.min(99, line.quantity + 1) } : line));
      return [...current, { key: `${product.id}-${Date.now()}`, productId: product.id, name: product.name, priceCents: product.priceCents, quantity: 1, note: '' }];
    });
  }

  function changeQuantity(key: string, delta: number) {
    setLines((current) => current.flatMap((line) => {
      if (line.key !== key) return [line];
      const quantity = line.quantity + delta;
      return quantity <= 0 ? [] : [{ ...line, quantity: Math.min(99, quantity) }];
    }));
  }

  function setLineNote(key: string, value: string) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, note: value.slice(0, 300) } : line)));
  }

  function removeLine(key: string) {
    setLines((current) => current.filter((line) => line.key !== key));
  }

  async function submit() {
    setSubmitError('');
    if (lines.length === 0) {
      setSubmitError('Adicione ao menos um item à comanda.');
      return;
    }
    if (type === 'local' && !Number(tableNumber)) {
      setSubmitError('Informe o número da mesa.');
      return;
    }
    if (type === 'delivery' && !customerId && !customerName.trim()) {
      setSubmitError('Selecione um cliente ou informe o nome da pessoa que receberá a entrega.');
      return;
    }
    const merged = new Map<number, { productId: number; quantity: number; note: string }>();
    for (const line of lines) {
      const previous = merged.get(line.productId);
      if (previous && previous.note !== line.note) {
        setSubmitError('Há itens repetidos com observações diferentes. Ajuste antes de enviar.');
        return;
      }
      merged.set(line.productId, { productId: line.productId, quantity: (previous?.quantity ?? 0) + line.quantity, note: line.note });
    }
    setSubmitting(true);
    try {
      const order = await request<Order>('/pedidos', {
        method: 'POST',
        body: JSON.stringify({
          type,
          tableNumber: type === 'local' ? Number(tableNumber) : null,
          customerId: customerId ? Number(customerId) : null,
          customerName: customerName.trim() || undefined,
          customerPhone: customerPhone.trim() || undefined,
          customerAddress: customerAddress.trim() || undefined,
          customerComplement: customerComplement.trim() || undefined,
          deliveryFeeCents: feeCents,
          note: note.trim(),
          items: [...merged.values()],
        }),
      });
      setCreatedId(order.id);
      setLines([]);
      setCustomerName('');
      setCustomerPhone('');
      setCustomerAddress('');
      setCustomerComplement('');
      setCustomerId('');
      setCartOpen(false);
    } catch (cause) {
      setSubmitError(cause instanceof ApiError ? cause.message : 'Não foi possível enviar a comanda.');
    } finally {
      setSubmitting(false);
    }
  }

  const cart = (
    <div className="flex h-full flex-col">
      <div className="border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold">Comanda</h2>
        <p className="mt-0.5 font-mono text-xs text-muted">{itemCount} item(ns) · {formatCents(subtotal)}</p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4">
        {lines.length === 0 ? (
          <p className="py-8 text-center text-sm leading-6 text-muted">Toque em um produto para adicioná-lo.<br />Os itens aparecem aqui.</p>
        ) : (
          <ul className="divide-y divide-line">
            {lines.map((line) => (
              <li className="py-3" key={line.key}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{line.name}</p>
                    <p className="font-mono text-xs text-muted">{formatCents(line.priceCents)} un.</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button aria-label={`Diminuir ${line.name}`} className="grid h-8 w-8 place-items-center rounded-sm border border-line text-base transition hover:border-line-strong" onClick={() => changeQuantity(line.key, -1)} type="button">−</button>
                    <span className="w-7 text-center font-mono text-sm tabular">{line.quantity}</span>
                    <button aria-label={`Aumentar ${line.name}`} className="grid h-8 w-8 place-items-center rounded-sm border border-line text-base transition hover:border-line-strong" onClick={() => changeQuantity(line.key, 1)} type="button">+</button>
                  </div>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <input aria-label={`Observação de ${line.name}`} className="h-8 min-w-0 flex-1 rounded-sm border border-line bg-paper px-2 text-xs outline-none focus:border-brand" onChange={(event) => setLineNote(line.key, event.target.value)} placeholder="Ex.: sem cebola" value={line.note} />
                  <span className="font-mono text-xs tabular">{formatCents(line.priceCents * line.quantity)}</span>
                  <button aria-label={`Remover ${line.name}`} className="grid h-8 w-8 place-items-center rounded-sm text-muted transition hover:bg-alert-soft hover:text-alert" onClick={() => removeLine(line.key)} type="button">×</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="border-t border-line px-4 py-3">
        {submitError && <p className="mb-3 rounded-sm border border-alert/25 bg-alert-soft px-3 py-2 text-xs leading-5 text-alert" role="alert">{submitError}</p>}
        <dl className="space-y-1.5 text-sm">
          <div className="flex justify-between"><dt className="text-ink-soft">Subtotal</dt><dd className="font-mono tabular">{formatCents(subtotal)}</dd></div>
          {type === 'delivery' && <div className="flex justify-between"><dt className="text-ink-soft">Taxa de entrega</dt><dd className="font-mono tabular">{formatCents(feeCents)}</dd></div>}
          <div className="flex justify-between border-t border-line pt-2 text-base font-semibold"><dt>Total</dt><dd className="font-mono tabular">{formatCents(total)}</dd></div>
        </dl>
        <button className="mt-3 inline-flex h-12 w-full items-center justify-center rounded-sm bg-brand text-sm font-semibold text-white transition hover:bg-brand-deep disabled:cursor-not-allowed disabled:opacity-60" disabled={submitting || lines.length === 0} onClick={submit} type="button">
          {submitting ? 'Enviando…' : 'Enviar para a cozinha'}
        </button>
      </div>
    </div>
  );

  return (
    <>
      <PageHeader description="Monte a comanda do cliente. O total é calculado pelo servidor ao enviar." eyebrow="Salão" title="Nova comanda" />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          <fieldset className="mb-5">
            <legend className="mb-2 text-sm font-medium">Onde o pedido será servido</legend>
            <div className="grid grid-cols-3 gap-2">
              {TYPE_OPTIONS.map((option) => (
                <button aria-pressed={type === option.value} className={`flex flex-col items-start gap-0.5 rounded-sm border px-3 py-2.5 text-left transition ${type === option.value ? 'border-brand bg-brand text-white' : 'border-line-strong bg-surface hover:border-brand'}`} key={option.value} onClick={() => setType(option.value)} type="button">
                  <span className="text-sm font-semibold">{option.label}</span>
                  <span className={`text-[11px] ${type === option.value ? 'text-white/70' : 'text-muted'}`}>{option.hint}</span>
                </button>
              ))}
            </div>
            <div className="mt-3 grid gap-3 rounded-sm border border-line bg-surface p-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <p className="text-sm font-semibold">Cliente da comanda</p>
                <p className="mt-0.5 text-xs leading-5 text-muted">O nome aparece na comanda. Com telefone válido, a pessoa entra no cadastro de clientes automaticamente.</p>
              </div>
              <label className="block sm:col-span-2">
                <span className="mb-1.5 block text-sm font-medium">Nome do cliente{type === 'delivery' ? ' *' : ' (opcional)'}</span>
                <input className="h-11 w-full rounded-sm border border-line-strong bg-paper px-3.5 text-base outline-none focus:border-brand focus:bg-white" maxLength={160} onChange={(event) => setCustomerName(event.target.value)} placeholder="Ex.: Maria Silva" value={customerName} required={type === 'delivery'} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium">Telefone / WhatsApp</span>
                <input autoComplete="tel" className="h-11 w-full rounded-sm border border-line-strong bg-paper px-3.5 font-mono text-base outline-none focus:border-brand focus:bg-white" maxLength={30} onChange={(event) => setCustomerPhone(event.target.value)} placeholder="(11) 99999-9999" value={customerPhone} />
                <span className="mt-1 block text-xs text-muted">Opcional em mesa/balcão; obrigatório para identificar o cadastro.</span>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium">Cliente já cadastrado</span>
                <input className="h-11 w-full rounded-sm border border-line-strong bg-paper px-3.5 text-base outline-none focus:border-brand focus:bg-white" onChange={(event) => setCustomerSearch(event.target.value)} placeholder="Buscar nome ou telefone" type="search" value={customerSearch} />
              </label>
              {visibleCustomers.length > 0 && (
                <div className="flex max-h-32 flex-wrap gap-1.5 sm:col-span-2" role="group" aria-label="Clientes encontrados">
                  {visibleCustomers.slice(0, 8).map((customer) => (
                    <button aria-pressed={customerId === String(customer.id)} className={`rounded-sm border px-2.5 py-1.5 text-xs font-medium transition ${customerId === String(customer.id) ? 'border-brand bg-brand text-white' : 'border-line bg-paper text-ink-soft hover:border-brand'}`} key={customer.id} onClick={() => { setCustomerId(String(customer.id)); setCustomerName(customer.name); setCustomerPhone(customer.phone); setCustomerAddress(customer.address); setCustomerComplement(customer.complement); }} type="button">
                      {customer.name} · {customer.phone}
                    </button>
                  ))}
                </div>
              )}
              {type === 'local' && (
                <label className="block">
                  <span className="mb-1.5 block text-sm font-medium">Número da mesa</span>
                  <input className="h-11 w-full rounded-sm border border-line-strong bg-paper px-3.5 font-mono text-base outline-none focus:border-brand focus:bg-white" inputMode="numeric" max={999} min={1} onChange={(event) => setTableNumber(event.target.value)} required type="number" value={tableNumber} />
                </label>
              )}
              {type === 'delivery' && (
                <>
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-medium">Endereço de entrega</span>
                    <input autoComplete="street-address" className="h-11 w-full rounded-sm border border-line-strong bg-paper px-3.5 text-base outline-none focus:border-brand focus:bg-white" maxLength={300} onChange={(event) => setCustomerAddress(event.target.value)} placeholder="Rua, número, bairro" value={customerAddress} />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-medium">Complemento</span>
                    <input className="h-11 w-full rounded-sm border border-line-strong bg-paper px-3.5 text-base outline-none focus:border-brand focus:bg-white" maxLength={200} onChange={(event) => setCustomerComplement(event.target.value)} placeholder="Apto, bloco, referência" value={customerComplement} />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-medium">Taxa de entrega (R$)</span>
                    <input className="h-11 w-full rounded-sm border border-line-strong bg-paper px-3.5 font-mono text-base outline-none focus:border-brand focus:bg-white" inputMode="decimal" onChange={(event) => setDeliveryFee(event.target.value)} placeholder="0,00" value={deliveryFee} />
                  </label>
                </>
              )}
            </div>
          </fieldset>

          <div className="mb-3 flex flex-wrap items-center gap-2">
            <label className="relative min-w-[180px] flex-1">
              <span className="sr-only">Buscar produto</span>
              <input className="h-11 w-full rounded-sm border border-line-strong bg-surface px-3.5 text-sm outline-none focus:border-brand" onChange={(event) => setSearch(event.target.value)} placeholder="Buscar produto" type="search" value={search} />
            </label>
          </div>
          <div className="mb-4 -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            <button aria-pressed={category === 'todas'} className={`shrink-0 rounded-sm border px-3 py-1.5 text-xs font-medium transition ${category === 'todas' ? 'border-brand bg-brand-soft text-brand-deep' : 'border-line bg-surface text-ink-soft hover:border-line-strong'}`} onClick={() => setCategory('todas')} type="button">Todos</button>
            {categoryOptions.map((item) => (
              <button aria-pressed={category === String(item.id)} className={`shrink-0 rounded-sm border px-3 py-1.5 text-xs font-medium transition ${category === String(item.id) ? 'border-brand bg-brand-soft text-brand-deep' : 'border-line bg-surface text-ink-soft hover:border-line-strong'}`} key={item.id} onClick={() => setCategory(String(item.id))} type="button">
                {item.name}
              </button>
            ))}
          </div>

          <StateView error={error} loading={loading} onRetry={reload} />
          {products && visibleProducts.length === 0 && !loading ? (
            <p className="rounded-sm border border-dashed border-line-strong bg-surface px-4 py-10 text-center text-sm text-ink-soft">Nenhum produto encontrado. Ajuste a busca ou peça ao administrador para cadastrar o item.</p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {visibleProducts.map((product) => (
                <li key={product.id}>
                  <button className="group flex h-full w-full flex-col justify-between gap-3 rounded-sm border border-line bg-surface p-3.5 text-left transition hover:border-brand hover:shadow-sm" onClick={() => addProduct(product)} type="button">
                    <span>
                      <span className="block text-sm font-semibold leading-5">{product.name}</span>
                      <span className="mt-0.5 line-clamp-2 block text-xs leading-5 text-muted">{product.description || product.category}</span>
                    </span>
                    <span className="flex items-center justify-between">
                      <span className="font-mono text-sm tabular">{formatCents(product.priceCents)}</span>
                      <span aria-hidden="true" className="grid h-7 w-7 place-items-center rounded-sm bg-brand-soft font-mono text-sm text-brand-deep transition group-hover:bg-brand group-hover:text-white">+</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-6 h-[calc(100dvh-3rem)] overflow-hidden rounded-sm border border-line bg-surface">{cart}</div>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-[68px] z-20 border-t border-line bg-surface/95 px-4 py-2.5 backdrop-blur lg:hidden">
        <label className="mb-2 block">
          <span className="sr-only">Observação geral do pedido</span>
          <input className="h-10 w-full rounded-sm border border-line bg-paper px-3 text-sm outline-none focus:border-brand" maxLength={1000} onChange={(event) => setNote(event.target.value)} placeholder="Observação geral (opcional)" value={note} />
        </label>
        <button className="flex h-12 w-full items-center justify-between rounded-sm bg-brand px-4 text-sm font-semibold text-white disabled:opacity-60" disabled={lines.length === 0} onClick={() => setCartOpen(true)} type="button">
          <span>Ver comanda · {itemCount}</span><span className="font-mono tabular">{formatCents(total)}</span>
        </button>
      </div>

      <div className="mt-4 hidden lg:block">
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">Observação geral</span>
          <textarea className="h-20 w-full resize-none rounded-sm border border-line-strong bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-brand" maxLength={1000} onChange={(event) => setNote(event.target.value)} placeholder="Ex.: cliente com pressa, mesa perto da janela" value={note} />
        </label>
      </div>

      <Dialog onClose={() => setCartOpen(false)} open={cartOpen} title="Comanda">
        <div className="-mx-5 -my-4 max-h-[65dvh]">{cart}</div>
      </Dialog>

      <Dialog
        footer={<><button className="h-10 rounded-sm border border-line bg-white px-4 text-sm font-medium" onClick={() => navigate('/pedidos')} type="button">Ver comandas</button><button className="h-10 rounded-sm bg-brand px-4 text-sm font-semibold text-white" onClick={() => { setCreatedId(null); }} type="button">Lançar outra</button></>}
        onClose={() => setCreatedId(null)}
        open={createdId !== null}
        title="Comanda enviada"
      >
        <p className="text-sm leading-6 text-ink-soft">A comanda <span className="font-mono font-semibold text-ink">#{String(createdId ?? 0).padStart(4, '0')}</span> foi registrada e já está na fila da cozinha.</p>
      </Dialog>
    </>
  );
}
