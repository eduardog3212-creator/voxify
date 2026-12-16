// Banco: Neon (produção, via DATABASE_URL) ou PGlite em memória (só para testes locais)
let _p;
function getSql() { return (_p ||= init()); }
async function init() {
  let sql;
  if (process.env.DATABASE_URL) {
    const { neon } = await import('@neondatabase/serverless');
    const n = neon(process.env.DATABASE_URL);
    // compatível com @neondatabase/serverless 0.10.x (n(text, params)) e 1.x (n.query)
    sql = (text, params = []) => (typeof n.query === 'function' ? n.query(text, params) : n(text, params));
  } else {
    if (process.env.VERCEL) throw new Error('DATABASE_URL não configurada na Vercel');
    const { PGlite } = await import('@electric-sql/pglite');
    const db = new PGlite();
    sql = async (text, params = []) => (await db.query(text, params)).rows;
  }
  const T = [
    `CREATE TABLE IF NOT EXISTS products (id SERIAL PRIMARY KEY, slug TEXT UNIQUE NOT NULL, title TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS orders (id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, token TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)`,
    `CREATE TABLE IF NOT EXISTS coupons (id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS affiliates (id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS admins (id SERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, pass_hash TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now())`,
  ];
  for (const t of T) await sql(t);
  // colunas (ALTER ... IF NOT EXISTS permite evoluir o banco sem perder dados)
  const C = {
    products: ["description TEXT DEFAULT ''", 'price_cents INT NOT NULL DEFAULT 0', 'compare_price_cents INT DEFAULT 0', "category TEXT DEFAULT 'Geral'",
      "cover TEXT DEFAULT ''", "badge TEXT DEFAULT ''", "delivery_link TEXT DEFAULT ''", "delivery_note TEXT DEFAULT ''", "details TEXT DEFAULT ''",
      "benefits TEXT DEFAULT ''", "faq TEXT DEFAULT '[]'", "testimonials TEXT DEFAULT '[]'", "video_url TEXT DEFAULT ''", "card_link TEXT DEFAULT ''",
      'bump_product_id INT', 'guarantee_days INT DEFAULT 7', 'active BOOLEAN DEFAULT TRUE', 'sort INT DEFAULT 0', 'sold_out BOOLEAN DEFAULT FALSE'],
    orders: ['product_id INT', 'bump_id INT', 'product_title TEXT', 'price_cents INT', 'subtotal_cents INT', 'discount_cents INT DEFAULT 0', 'coupon_code TEXT',
      'aff_code TEXT', 'name TEXT', 'whatsapp TEXT', 'email TEXT', 'cpf TEXT', "status TEXT DEFAULT 'pending'", "notes TEXT DEFAULT ''",
      'receipt_mime TEXT', 'receipt_data TEXT', 'receipt_at TIMESTAMPTZ', 'paid_at TIMESTAMPTZ', 'mp_payment_id TEXT', 'mp_qr TEXT', 'mp_qr_b64 TEXT', 'mp_expires TIMESTAMPTZ'],
    coupons: ["type TEXT DEFAULT 'percent'", 'value INT DEFAULT 0', 'product_id INT', 'max_uses INT', 'uses INT DEFAULT 0', 'expires_at TIMESTAMPTZ', 'active BOOLEAN DEFAULT TRUE'],
    affiliates: ['commission_percent INT DEFAULT 10', "whatsapp TEXT DEFAULT ''", 'active BOOLEAN DEFAULT TRUE'],
    admins: ["name TEXT DEFAULT ''", "role TEXT DEFAULT 'owner'"],
  };
  for (const [t, cols] of Object.entries(C)) for (const c of cols) await sql(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS ${c}`);
  // Produtos de vitrine (esgotados): criados uma única vez. Se você apagar, não voltam.
  try {
    if (!(await sql(`SELECT 1 FROM settings WHERE key='seed_vitrine_v1'`)).length) {
      for (const p of require('./seed.js')) {
        await sql(
          `INSERT INTO products (slug,title,description,price_cents,compare_price_cents,category,cover,badge,sold_out,active,sort,guarantee_days)
           VALUES ($1,$2,$3,$4,$5,$6,$7,'',TRUE,TRUE,-1,7) ON CONFLICT (slug) DO NOTHING`,
          [p.slug, p.title, p.description, p.price, p.compare, p.category, `/covers/${p.slug}.jpg`]);
      }
      await sql(`INSERT INTO settings (key,value) VALUES ('seed_vitrine_v1','1') ON CONFLICT (key) DO NOTHING`);
    }
  } catch (e) { console.error('seed vitrine:', e.message); }
  return sql;
}
module.exports = { getSql };
