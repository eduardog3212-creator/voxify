const crypto = require('crypto');
const SECRET = () => process.env.SESSION_SECRET || process.env.ADMIN_SETUP_CODE || 'dev-secret';
const mac = body => crypto.createHmac('sha256', SECRET()).update(body).digest('base64url');
function hashPassword(pw) { const s = crypto.randomBytes(16).toString('hex'); return s + ':' + crypto.scryptSync(pw, s, 64).toString('hex'); }
function verifyPassword(pw, stored) {
  const [s, h] = String(stored || '').split(':'); if (!s || !h) return false;
  const a = crypto.scryptSync(String(pw), s, 64), b = Buffer.from(h, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function makeSession(admin) {
  const body = Buffer.from(JSON.stringify({ id: admin.id, exp: Date.now() + 30 * 864e5 })).toString('base64url');
  return `sess=${body}.${mac(body)}; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=${30 * 86400}`;
}
function readSession(req) {
  const m = /(?:^|;\s*)sess=([^;]+)/.exec(req.headers.cookie || ''); if (!m) return null;
  const [body, sig] = m[1].split('.'); if (!body || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(mac(body)); if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const p = JSON.parse(Buffer.from(body, 'base64url').toString()); return p.exp > Date.now() ? p : null; } catch { return null; }
}
module.exports = { hashPassword, verifyPassword, makeSession, readSession };
