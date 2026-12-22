// Mercado Pago: Pix com confirmação automática (mesmo método do Voxify) + cartão pelo Checkout Pro
const BASE = () => process.env.MP_API_BASE || 'https://api.mercadopago.com';
const enabled = () => !!process.env.MP_ACCESS_TOKEN;
const PAID = ['paid', 'delivered'];
async function mp(path, opts = {}) {
  const r = await fetch(BASE() + path, { ...opts, headers: { Authorization: 'Bearer ' + process.env.MP_ACCESS_TOKEN, 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || 'Mercado Pago respondeu ' + r.status);
  return j;
}
const offset3 = t => new Date(t - 3 * 3600e3).toISOString().replace('Z', '-03:00');
const site = req => process.env.SITE_URL || 'https://' + req.headers.host;
const title = o => 'Vídeo do Papai Noel - pedido ' + o.code;

async function ensurePix(sql, o, req) {
  if (o.mp_qr && o.mp_expires && new Date(o.mp_expires) > new Date()) return { qr: o.mp_qr, qr_b64: o.mp_qr_b64 };
  const [first, ...rest] = o.name.trim().split(/\s+/);
  const expires = Date.now() + 60 * 60000;
  const p = await mp('/v1/payments', {
    method: 'POST', headers: { 'X-Idempotency-Key': o.code + '-' + Date.now() },
    body: JSON.stringify({
      transaction_amount: o.price_cents / 100, description: title(o), payment_method_id: 'pix', external_reference: o.code,
      date_of_expiration: offset3(expires), notification_url: site(req) + '/api/noel-webhook',
      payer: { email: o.email, first_name: first, last_name: rest.join(' ') || first },
    }),
  });
  const td = p.point_of_interaction && p.point_of_interaction.transaction_data;
  if (!td || !td.qr_code) throw new Error('Mercado Pago não devolveu o QR Code');
  await sql('UPDATE noel_orders SET mp_payment_id=$1, mp_qr=$2, mp_qr_b64=$3, mp_expires=$4 WHERE id=$5', [String(p.id), td.qr_code, td.qr_code_base64 || '', new Date(expires).toISOString(), o.id]);
  return { qr: td.qr_code, qr_b64: td.qr_code_base64 || '' };
}

// Cartão: a página de pagamento é do próprio Mercado Pago (os dados do cartão nunca passam pelo site)
async function cardCheckout(o, req) {
  const back = `${site(req)}/noel/pedido?c=${o.code}&t=${o.token}`;
  const p = await mp('/checkout/preferences', {
    method: 'POST', body: JSON.stringify({
      items: [{ title: title(o), quantity: 1, currency_id: 'BRL', unit_price: o.price_cents / 100 }],
      external_reference: o.code, notification_url: site(req) + '/api/noel-webhook', payer: { email: o.email },
      back_urls: { success: back, pending: back, failure: back }, auto_return: 'approved',
      payment_methods: { installments: 12, excluded_payment_types: [{ id: 'ticket' }] },
    }),
  });
  return p.init_point;
}

// O Mercado Pago é a fonte da verdade: só marca como pago se a API dele confirmar valor e pedido
async function apply(sql, p) {
  const o = p.external_reference && (await sql('SELECT id,price_cents,status,mp_payment_id FROM noel_orders WHERE code=$1', [p.external_reference]))[0];
  if (!o) return;
  if (p.status === 'approved' && Math.round(p.transaction_amount * 100) === o.price_cents) {
    await sql("UPDATE noel_orders SET status='paid', paid_at=COALESCE(paid_at, now()), mp_payment_id=$2 WHERE id=$1 AND status='pending'", [o.id, String(p.id)]);
  } else if (['refunded', 'charged_back'].includes(p.status) && String(p.id) === o.mp_payment_id) {
    await sql("UPDATE noel_orders SET status='refunded' WHERE id=$1", [o.id]);
  }
}
const settle = async (sql, id) => apply(sql, await mp('/v1/payments/' + encodeURIComponent(id)));
// reforço caso o aviso (webhook) atrase ou falhe
async function reconcile(sql, code) {
  const j = await mp('/v1/payments/search?sort=date_created&criteria=desc&external_reference=' + encodeURIComponent(code));
  for (const p of j.results || []) await apply(sql, p);
}
module.exports = { enabled, ensurePix, cardCheckout, settle, reconcile, PAID };
