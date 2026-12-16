// Integração Mercado Pago (Pix com confirmação automática). Ativa quando MP_ACCESS_TOKEN existe.
const BASE = () => process.env.MP_API_BASE || 'https://api.mercadopago.com';
const enabled = () => !!process.env.MP_ACCESS_TOKEN;
const EXPIRE_MIN = 60;

async function mp(path, opts = {}) {
  const r = await fetch(BASE() + path, { ...opts, headers: { Authorization: 'Bearer ' + process.env.MP_ACCESS_TOKEN, 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.message || 'Mercado Pago respondeu ' + r.status); e.mp = j; e.status = r.status; throw e; }
  return j;
}
const offset3 = t => new Date(t - 3 * 3600e3).toISOString().replace('Z', '-03:00'); // horário de Brasília

// cria (ou reaproveita) a cobrança Pix do pedido
async function ensurePix(sql, o, host) {
  if (o.mp_payment_id && o.mp_qr && o.mp_expires && new Date(o.mp_expires) > new Date()) return { qr: o.mp_qr, qr_b64: o.mp_qr_b64, expires: o.mp_expires };
  const [first, ...rest] = String(o.name || 'Cliente').trim().split(/\s+/);
  const expires = Date.now() + EXPIRE_MIN * 60000;
  const body = {
    transaction_amount: o.price_cents / 100, description: String(o.product_title || 'Pedido').slice(0, 200), payment_method_id: 'pix',
    external_reference: o.code, date_of_expiration: offset3(expires), notification_url: (process.env.SITE_URL || 'https://' + host) + '/api/webhook',
    payer: { email: o.email, first_name: first, last_name: rest.join(' ') || first, ...(o.cpf ? { identification: { type: 'CPF', number: o.cpf } } : {}) },
  };
  const p = await mp('/v1/payments', { method: 'POST', headers: { 'X-Idempotency-Key': o.code + '-' + Date.now() }, body: JSON.stringify(body) });
  const td = p.point_of_interaction && p.point_of_interaction.transaction_data;
  if (!td || !td.qr_code) throw new Error('Mercado Pago não devolveu o QR Code');
  await sql('UPDATE orders SET mp_payment_id=$1, mp_qr=$2, mp_qr_b64=$3, mp_expires=$4 WHERE id=$5', [String(p.id), td.qr_code, td.qr_code_base64 || '', new Date(expires).toISOString(), o.id]);
  return { qr: td.qr_code, qr_b64: td.qr_code_base64 || '', expires: new Date(expires).toISOString() };
}

// confere o pagamento no Mercado Pago (fonte da verdade) e marca o pedido como pago
async function settleByPaymentId(sql, paymentId) {
  const p = await mp('/v1/payments/' + encodeURIComponent(paymentId));
  const o = p.external_reference && (await sql('SELECT id,code,price_cents,status FROM orders WHERE code=$1', [p.external_reference]))[0];
  if (!o) return { ok: false, reason: 'pedido não encontrado' };
  if (p.status === 'approved') {
    if (Math.round(p.transaction_amount * 100) !== o.price_cents) return { ok: false, reason: 'valor diferente do pedido' };
    await sql("UPDATE orders SET status='paid', paid_at=COALESCE(paid_at, now()) WHERE id=$1 AND status IN ('pending','receipt_sent','canceled')", [o.id]);
    return { ok: true, paid: true, code: o.code };
  }
  return { ok: true, paid: false, status: p.status };
}
module.exports = { enabled, ensurePix, settleByPaymentId };
