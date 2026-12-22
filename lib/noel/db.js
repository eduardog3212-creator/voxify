// Usa o mesmo banco do Voxify; só acrescenta a tabela noel_orders
const base = require('../db');
let _t;
async function getSql() {
  const sql = await base.getSql();
  await (_t ||= create(sql).catch(e => { _t = null; throw e; }));
  return sql;
}
async function create(sql) {
  await sql(`CREATE TABLE IF NOT EXISTS noel_orders (
    id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, token TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now(),
    type TEXT NOT NULL, people TEXT NOT NULL, sender TEXT NOT NULL, pride TEXT NOT NULL, deal TEXT DEFAULT '', extra TEXT DEFAULT '',
    name TEXT NOT NULL, whatsapp TEXT NOT NULL, email TEXT NOT NULL, price_cents INT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending', paid_at TIMESTAMPTZ, video_h TEXT DEFAULT '', video_v TEXT DEFAULT '',
    mp_payment_id TEXT, mp_qr TEXT, mp_qr_b64 TEXT, mp_expires TIMESTAMPTZ)`);
}
module.exports = { getSql };
