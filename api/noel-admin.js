// Pedidos do Noel: protegido pelo login de dono do Voxify
const { getSql } = require('../lib/noel/db');
const { readSession } = require('../lib/auth');
module.exports = async (req, res) => {
  try {
    const sql = await getSql(), b = req.body || {};
    // mesmo login do painel do Voxify (só o dono)
    const ses = readSession(req);
    const me = ses && (await sql('SELECT role FROM admins WHERE id=$1', [ses.id]))[0];
    if (!me || me.role !== 'owner') return res.status(401).json({ error: 'Entre no painel do Voxify primeiro.' });
    if (req.method === 'POST') {
      if (!['pending', 'paid', 'delivered', 'refunded', 'canceled'].includes(b.status)) return res.status(400).json({ error: 'Status inválido' });
      const link = v => /^https:\/\/\S+$/.test(String(v || '').trim()) ? String(v).trim() : '';
      await sql(`UPDATE noel_orders SET status=$1, video_h=$2, video_v=$3, paid_at=CASE WHEN $1 IN ('paid','delivered') AND paid_at IS NULL THEN now() ELSE paid_at END WHERE id=$4`,
        [b.status, link(b.video_h), link(b.video_v), +b.id]);
      return res.status(200).json({ ok: true });
    }
    return res.status(200).json(await sql(`SELECT id,code,token,created_at,type,people,sender,pride,deal,extra,name,whatsapp,email,price_cents,status,video_h,video_v FROM noel_orders ORDER BY (status='paid') DESC, id DESC LIMIT 1000`));
  } catch (e) { console.error(e); return res.status(500).json({ error: 'Erro no servidor.' }); }
};
