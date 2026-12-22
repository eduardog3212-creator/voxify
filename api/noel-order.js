// r = create | pix | card | status
const crypto = require('crypto');
const { getSql } = require('../lib/noel/db');
const { price, MAX_KIDS } = require('../lib/noel/price');
const mp = require('../lib/noel/mp');
const txt = (v, n) => String(v ?? '').trim().slice(0, n);

module.exports = async (req, res) => {
  try {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Método inválido' });
    const sql = await getSql(), r = req.query.r, b = req.body || {};

    if (r === 'create') {
      const type = b.type === 'adulto' ? 'adulto' : 'crianca';
      const people = (Array.isArray(b.people) ? b.people : []).map(p => ({ name: txt(p.name, 40), age: Math.floor(+p.age || 0), say: txt(p.say, 60) }));
      const max = type === 'adulto' ? 1 : MAX_KIDS;
      if (!people.length || people.length > max || people.some(p => !p.name || p.age < 1 || p.age > 120)) return res.status(400).json({ error: 'Confira o nome e a idade de quem vai receber.' });
      const sender = txt(b.sender, 80), pride = txt(b.pride, 300), name = txt(b.name, 80), email = txt(b.email, 120).toLowerCase(), whatsapp = txt(b.whatsapp, 30).replace(/\D/g, '');
      if (!sender || !pride) return res.status(400).json({ error: 'Responda quem envia o recado e o motivo de orgulho.' });
      if (!name || !/^\S+@\S+\.\S+$/.test(email) || whatsapp.length < 10 || whatsapp.length > 13) return res.status(400).json({ error: 'Confira seu nome, e-mail e WhatsApp com DDD.' });
      if (b.consent !== true) return res.status(400).json({ error: 'É preciso confirmar a autorização para continuar.' });
      const code = 'N' + crypto.randomBytes(4).toString('hex').toUpperCase(), token = crypto.randomBytes(18).toString('base64url');
      const cents = price(type, people.length);
      await sql(`INSERT INTO noel_orders (code,token,type,people,sender,pride,deal,extra,name,whatsapp,email,price_cents) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [code, token, type, JSON.stringify(people), sender, pride, txt(b.deal, 300), txt(b.extra, 300), name, whatsapp, email, cents]);
      return res.status(200).json({ code, token, price_cents: cents });
    }

    const o = (await sql('SELECT * FROM noel_orders WHERE code=$1', [txt(b.code, 20)]))[0];
    if (!o || o.token !== b.token) return res.status(404).json({ error: 'Pedido não encontrado.' });

    if (r === 'pix' || r === 'card') {
      if (o.status !== 'pending') return res.status(200).json({ status: o.status });
      if (!mp.enabled()) return res.status(503).json({ error: 'Pagamento ainda não configurado. Fale com a gente pelo WhatsApp.' });
      if (r === 'card') return res.status(200).json({ url: await mp.cardCheckout(o, req) });
      return res.status(200).json({ status: o.status, ...(await mp.ensurePix(sql, o, req)) });
    }
    if (r === 'status') {
      if (o.status === 'pending' && mp.enabled()) { try { await mp.reconcile(sql, o.code); } catch (e) { console.error(e.message); } }
      const x = (await sql('SELECT status,video_h,video_v FROM noel_orders WHERE id=$1', [o.id]))[0];
      const done = x.status === 'delivered';
      return res.status(200).json({ code: o.code, price_cents: o.price_cents, status: x.status, video_h: done ? x.video_h : '', video_v: done ? x.video_v : '' });
    }
    return res.status(404).json({ error: 'Rota inválida' });
  } catch (e) { console.error(e); return res.status(500).json({ error: 'Algo deu errado. Tente de novo em instantes.' }); }
};
