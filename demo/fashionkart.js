export const scenarios = ['normal', 'payment-spike', 'stock-shortage', 'sizing-refunds', 'missing-data'];
export const datasets = [
  'products',
  'orders',
  'order_items',
  'payments',
  'refunds',
  'inventory_events',
  'feedback',
];
// Fixed UTC dates are also the same calendar dates in FashionKart's Asia/Kolkata timezone.
export function fashionkart(scenario = 'payment-spike') {
  if (!scenarios.includes(scenario)) throw new Error('Unknown synthetic scenario');
  const rows = Object.fromEntries(datasets.map((d) => [d, []]));
  const add = (type, id, at, fields) => rows[type].push({ external_id: id, occurred_at: at, ...fields });
  add('products', 'shirt', '2026-11-25T04:00:00Z', { name: 'Oxford shirt', category: 'Clothing' });
  for (const day of [26, 27]) {
    const current = day === 27;
    const n = current && scenario === 'missing-data' ? 0 : 100;
    for (let i = 0; i < n; i++) {
      const at =
        '2026-11-' +
        day +
        'T' +
        String(4 + Math.floor(i / 12)).padStart(2, '0') +
        ':' +
        String((i % 12) * 5).padStart(2, '0') +
        ':00Z';
      const order_id = 'ord-' + day + '-' + i;
      const method = i < 80 ? 'UPI' : 'CARD';
      const ok = i >= 80 || i < (current && scenario === 'payment-spike' ? 25 : 60);
      add('orders', order_id, at, {
        status: ok ? 'completed' : 'placed',
        amount_minor: 100000,
        currency: 'INR',
      });
      add('order_items', 'item-' + order_id, at, { order_id, product_id: 'shirt', quantity: 1 });
      add('payments', 'pay-' + order_id, at, {
        order_id,
        status: ok ? 'captured' : 'failed',
        amount_minor: 100000,
        currency: 'INR',
        method,
        failure_reason: ok ? null : 'TIMEOUT',
      });
      if (i < (current && scenario === 'sizing-refunds' ? 14 : 2))
        add('refunds', 'refund-' + order_id, at, {
          order_id,
          payment_id: 'pay-' + order_id,
          status: 'completed',
          amount_minor: 100000,
          currency: 'INR',
        });
      if (
        i === 0 ||
        (!ok && i % (current && scenario === 'payment-spike' ? 4 : 16) === 0) ||
        (current && scenario === 'sizing-refunds' && i < 14)
      )
        add('feedback', 'rev-' + order_id, at, {
          order_id,
          product_id: 'shirt',
          method,
          channel: 'review',
          rating: ok && scenario !== 'sizing-refunds' ? 5 : 1,
          text: !ok
            ? 'UPI payment timed out. Money deducted but order not confirmed.'
            : scenario === 'sizing-refunds'
              ? 'The shirt size is too small. I requested a refund.'
              : 'Comfortable shirt and excellent quality.',
        });
    }
    if (n)
      add('inventory_events', 'stock-' + day, '2026-11-' + day + 'T13:00:00Z', {
        product_id: 'shirt',
        quantity: current && scenario === 'stock-shortage' ? 0 : 50,
      });
  }
  return rows;
}
export function toCsv(rows) {
  if (!rows.length) return '';
  const fields = Object.keys(rows[0]);
  const cell = (v) => '"' + String(v ?? '').replaceAll('"', '""') + '"';
  return [fields.join(','), ...rows.map((r) => fields.map((k) => cell(r[k])).join(','))].join('\n');
}
