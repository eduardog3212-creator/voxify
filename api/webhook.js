// Aviso automático do Mercado Pago: quando o Pix é pago, o pedido vira "Pago" sozinho.
const { getSql } = require('../lib/db');
const mp = require('../lib/mp');
module.exports = async (req, res) => {
  try {
    const id = (req.query && (req.query['data.id'] || req.query.id)) || (req.body && req.body.data && req.body.data.id);
    const type = (req.query && req.query.type) || (req.body && (req.body.type || (req.body.action || '').split('.')[0]));
    if (!id || (type && type !== 'payment')) return res.status(200).json({ ok: true, ignored: true });
    if (!mp.enabled()) return res.status(200).json({ ok: true });
    const r = await mp.settleByPaymentId(await getSql(), id);
    return res.status(200).json(r);
  } catch (e) {
    if (e.status === 404) return res.status(200).json({ ok: true, ignored: true }); // pagamento que não é nosso
    console.error('webhook', e.message); return res.status(500).json({ error: 'retry' }); } // erro temporário: o Mercado Pago tenta de novo
};
