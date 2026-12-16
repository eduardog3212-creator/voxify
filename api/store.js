// Rotas públicas: settings | products | product | quote | order | receipt | track
const crypto = require('crypto');
const { getSql } = require('../lib/db');
const { getSettings, validCpf } = require('../lib/util');
const mp = require('../lib/mp');
const PUB = 'id,slug,title,description,price_cents,compare_price_cents,category,cover,badge,details,benefits,faq,testimonials,video_url,card_link,bump_product_id,guarantee_days,sold_out';

async function quote(sql, { product_id, bump, coupon }) {
  const p = (await sql('SELECT id,title,price_cents,bump_product_id,sold_out FROM products WHERE active AND id=$1', [product_id]))[0];
  if (!p) throw Object.assign(new Error('Produto não encontrado'), { status: 404 });
  if (p.sold_out) throw Object.assign(new Error('Este produto está esgotado no momento.'), { status: 400 });
  let b = null;
  if (bump && p.bump_product_id) b = (await sql('SELECT id,title,price_cents FROM products WHERE active AND NOT COALESCE(sold_out,false) AND id=$1', [p.bump_product_id]))[0] || null;
  const subtotal = p.price_cents + (b ? b.price_cents : 0);
  let discount = 0, c = null, msg = '';
  if (coupon) {
    c = (await sql('SELECT * FROM coupons WHERE active AND upper(code)=upper($1)', [String(coupon).trim()]))[0];
    if (!c) msg = 'Cupom inválido.';
    else if (c.expires_at && new Date(c.expires_at) < new Date()) { msg = 'Cupom expirado.'; c = null; }
    else if (c.max_uses != null && c.uses >= c.max_uses) { msg = 'Cupom esgotado.'; c = null; }
    else if (c.product_id && c.product_id !== p.id) { msg = 'Cupom não vale para este produto.'; c = null; }
    if (c) { discount = c.type === 'fixed' ? Math.min(c.value, subtotal) : Math.round(subtotal * Math.min(c.value, 100) / 100); msg = 'Cupom aplicado!'; }
  }
  return { p, b, c, subtotal, discount, total: subtotal - discount, coupon_ok: !!c, msg };
}
const items = async (sql, o) => (await sql('SELECT id,title,delivery_link,delivery_note FROM products WHERE id = ANY($1::int[])', [[o.product_id, o.bump_id].filter(Boolean)]));

module.exports = async (req, res) => {
  try {
    const sql = await getSql(), r = req.query.r, b = req.body || {};
    if (r === 'settings') return res.status(200).json(await getSettings(sql));
    if (r === 'products') return res.status(200).json(await sql(`SELECT ${PUB} FROM products WHERE active ORDER BY sort DESC, id DESC`));
    if (r === 'product') {
      const p = (await sql(`SELECT ${PUB} FROM products WHERE active AND slug=$1`, [req.query.slug]))[0];
      if (!p) return res.status(404).json({ error: 'Produto não encontrado' });
      p.bump = p.bump_product_id ? (await sql('SELECT id,title,description,price_cents,cover FROM products WHERE active AND NOT COALESCE(sold_out,false) AND id=$1', [p.bump_product_id]))[0] || null : null;
      return res.status(200).json(p);
    }
    if (r === 'quote' && req.method === 'POST') {
      const q = await quote(sql, b);
      return res.status(200).json({ subtotal: q.subtotal, discount: q.discount, total: q.total, coupon_ok: q.coupon_ok, msg: q.msg });
    }
    if (r === 'order' && req.method === 'POST') {
      const q = await quote(sql, b), s = await getSettings(sql);
      const n = String(b.name || '').trim(), w = String(b.whatsapp || '').replace(/\D/g, ''), e = String(b.email || '').trim().toLowerCase(), cpf = String(b.cpf || '').replace(/\D/g, '');
      if (n.length < 3 || w.length < 10 || !/^\S+@\S+\.\S+$/.test(e)) return res.status(400).json({ error: 'Confira nome, WhatsApp e e-mail.' });
      if ((s.require_cpf === '1' || cpf) && !validCpf(cpf)) return res.status(400).json({ error: 'CPF inválido.' });
      const code = 'P' + crypto.randomBytes(4).toString('hex').toUpperCase(), token = crypto.randomBytes(16).toString('hex');
      const title = q.p.title + (q.b ? ' + ' + q.b.title : '');
      const free = q.total <= 0;
      let aff = null;
      if (b.ref) aff = (await sql('SELECT code FROM affiliates WHERE active AND upper(code)=upper($1)', [String(b.ref)]))[0]?.code || null;
      await sql(`INSERT INTO orders (code,token,product_id,bump_id,product_title,price_cents,subtotal_cents,discount_cents,coupon_code,aff_code,name,whatsapp,email,cpf,status,paid_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,${free ? 'now()' : 'NULL'})`,
        [code, token, q.p.id, q.b ? q.b.id : null, title, q.total, q.subtotal, q.discount, q.c ? q.c.code : null, aff, n, w, e, cpf || null, free ? 'paid' : 'pending']);
      if (q.c) await sql('UPDATE coupons SET uses=uses+1 WHERE id=$1', [q.c.id]);
      return res.status(200).json({ code, token, product_title: title, price_cents: q.total, free });
    }
    if (r === 'pix' && req.method === 'POST') {
      const o = (await sql('SELECT * FROM orders WHERE code=$1 AND token=$2', [b.code || '', b.token || '']))[0];
      if (!o) return res.status(404).json({ error: 'Pedido não encontrado.' });
      if (!['pending', 'receipt_sent'].includes(o.status)) return res.status(200).json({ status: o.status });
      if (!mp.enabled()) return res.status(400).json({ error: 'Pix automático não está ativo.' });
      try { const p = await mp.ensurePix(sql, o, req.headers['x-forwarded-host'] || req.headers.host); return res.status(200).json({ status: o.status, ...p }); }
      catch (e) { console.error('pix', e.message, JSON.stringify(e.mp || {})); return res.status(502).json({ error: 'Não foi possível gerar o Pix automático agora.' }); }
    }
    if (r === 'status' && req.method === 'POST') {
      const o = (await sql('SELECT id,code,status,mp_payment_id FROM orders WHERE code=$1 AND token=$2', [b.code || '', b.token || '']))[0];
      if (!o) return res.status(404).json({ error: 'Pedido não encontrado.' });
      if (['pending', 'receipt_sent'].includes(o.status) && o.mp_payment_id && mp.enabled()) {
        try { const x = await mp.settleByPaymentId(sql, o.mp_payment_id); if (x.paid) o.status = 'paid'; } catch (e) { console.error('status', e.message); }
      }
      return res.status(200).json({ status: o.status });
    }
    if (r === 'receipt' && req.method === 'POST') {
      if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(b.mime || '') || !b.data) return res.status(400).json({ error: 'Arquivo inválido. Envie imagem ou PDF.' });
      if (b.data.length > 4_000_000) return res.status(413).json({ error: 'Arquivo grande demais.' });
      const rows = await sql("UPDATE orders SET receipt_mime=$1, receipt_data=$2, receipt_at=now(), status=CASE WHEN status='pending' THEN 'receipt_sent' ELSE status END WHERE code=$3 AND token=$4 RETURNING code", [b.mime, b.data, b.code, b.token]);
      return rows[0] ? res.status(200).json({ ok: true }) : res.status(404).json({ error: 'Pedido não encontrado.' });
    }
    if (r === 'track' && req.method === 'POST') {
      const o = (await sql(`SELECT code,product_id,bump_id,product_title,price_cents,name,status,created_at,paid_at FROM orders WHERE upper(code)=upper($1) AND (token=$2 OR lower(email)=lower($3))`, [b.code || '', b.token || '-', b.email || '-']))[0];
      if (!o) return res.status(404).json({ error: 'Pedido não encontrado. Confira o código e o e-mail.' });
      o.items = ['paid', 'delivered'].includes(o.status) ? (await items(sql, o)).map(({ title, delivery_link, delivery_note }) => ({ title, delivery_link, delivery_note })) : [];
      delete o.product_id; delete o.bump_id;
      return res.status(200).json(o);
    }
    res.status(404).json({ error: 'Rota inválida' });
  } catch (e) { console.error(e); res.status(e.status || 500).json({ error: e.status ? e.message : 'Erro interno' }); }
};
