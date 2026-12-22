const { getSql } = require('../lib/noel/db');
const mp = require('../lib/noel/mp');
module.exports = async (req, res) => {
  try {
    const q = req.query || {}, b = req.body || {};
    const id = (b.data && b.data.id) || q['data.id'] || (q.topic === 'payment' && q.id);
    const kind = b.type || q.type || q.topic;
    if (mp.enabled() && id && /^\d+$/.test(String(id)) && (!kind || kind === 'payment')) await mp.settle(await getSql(), id);
    return res.status(200).json({ ok: true });
  } catch (e) { console.error('webhook', e.message); return res.status(500).json({ ok: false }); }
};
