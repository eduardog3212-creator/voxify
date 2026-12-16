// Painel: state | setup | login | logout | me | password | stats | orders | order | receipt | export | products | product |
//         coupons | coupon | affiliates | affiliate | settings | team | member
const { getSql } = require('../lib/db');
const { hashPassword, verifyPassword, makeSession, readSession } = require('../lib/auth');
const { slugify, DEFAULTS, getSettings } = require('../lib/util');
const SUPPORT_OK = new Set(['me', 'logout', 'password', 'orders', 'order', 'receipt']);
const PAID = "('paid','delivered')";
const wait = ms => new Promise(r => setTimeout(r, ms));
const jsonArr = (v, fb = '[]') => { try { return JSON.stringify(JSON.parse(v)); } catch { return fb; } };

module.exports = async (req, res) => {
  try {
    const sql = await getSql(), r = req.query.r, b = req.body || {}, m = req.method;
    const count = +(await sql('SELECT COUNT(*)::int AS n FROM admins'))[0].n;
    if (r === 'state') return res.status(200).json({ needsSetup: count === 0, setupEnabled: !!process.env.ADMIN_SETUP_CODE });
    if (r === 'setup' && m === 'POST') {
      if (count > 0) return res.status(403).json({ error: 'O administrador já foi criado.' });
      if (!process.env.ADMIN_SETUP_CODE) return res.status(500).json({ error: 'Defina a variável ADMIN_SETUP_CODE na Vercel para criar o primeiro acesso.' });
      if (b.code !== process.env.ADMIN_SETUP_CODE) { await wait(800); return res.status(401).json({ error: 'Código de configuração incorreto.' }); }
      const email = String(b.email || '').trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(email) || String(b.password || '').length < 8) return res.status(400).json({ error: 'Informe e-mail válido e senha com 8+ caracteres.' });
      const a = (await sql("INSERT INTO admins (email,name,pass_hash,role) VALUES ($1,$2,$3,'owner') RETURNING id", [email, String(b.name || '').trim(), hashPassword(b.password)]))[0];
      res.setHeader('Set-Cookie', makeSession(a)); return res.status(200).json({ ok: true });
    }
    if (r === 'login' && m === 'POST') {
      const a = (await sql('SELECT * FROM admins WHERE lower(email)=lower($1)', [String(b.email || '').trim()]))[0];
      if (!a || !verifyPassword(b.password, a.pass_hash)) { await wait(800); return res.status(401).json({ error: 'E-mail ou senha incorretos.' }); }
      res.setHeader('Set-Cookie', makeSession(a)); return res.status(200).json({ ok: true });
    }
    if (r === 'logout') { res.setHeader('Set-Cookie', 'sess=; Path=/; HttpOnly; Max-Age=0'); return res.status(200).json({ ok: true }); }

    const ses = readSession(req);
    const me = ses && (await sql('SELECT id,email,name,role FROM admins WHERE id=$1', [ses.id]))[0];
    if (!me) return res.status(401).json({ error: 'Não autorizado' });
    if (me.role !== 'owner' && !SUPPORT_OK.has(r)) return res.status(403).json({ error: 'Sem permissão para esta área.' });
    if (me.role !== 'owner' && r === 'order' && (m === 'DELETE' || b.status === 'refunded')) return res.status(403).json({ error: 'Sem permissão.' });
    if (r === 'me') return res.status(200).json(me);
    if (r === 'password' && m === 'POST') {
      const a = (await sql('SELECT pass_hash FROM admins WHERE id=$1', [me.id]))[0];
      if (!verifyPassword(b.current, a.pass_hash)) return res.status(400).json({ error: 'Senha atual incorreta.' });
      if (String(b.password || '').length < 8) return res.status(400).json({ error: 'A nova senha precisa ter 8+ caracteres.' });
      await sql('UPDATE admins SET pass_hash=$1 WHERE id=$2', [hashPassword(b.password), me.id]); return res.status(200).json({ ok: true });
    }

    if (r === 'stats') {
      const t = (await sql(`SELECT COALESCE(SUM(price_cents) FILTER (WHERE status IN ${PAID}),0)::int rev, COUNT(*) FILTER (WHERE status IN ${PAID})::int sales,
        COUNT(*)::int total, COUNT(*) FILTER (WHERE status='pending')::int pending, COUNT(*) FILTER (WHERE status='receipt_sent')::int awaiting,
        COALESCE(SUM(price_cents) FILTER (WHERE status='receipt_sent'),0)::int awaiting_value,
        COALESCE(SUM(price_cents) FILTER (WHERE status='refunded'),0)::int refunded, COUNT(*) FILTER (WHERE status='refunded')::int refunds FROM orders`))[0];
      const series = await sql(`SELECT to_char(created_at AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD') d, COALESCE(SUM(price_cents) FILTER (WHERE status IN ${PAID}),0)::int rev,
        COUNT(*) FILTER (WHERE status IN ${PAID})::int n FROM orders WHERE created_at > now() - interval '31 days' GROUP BY 1 ORDER BY 1`);
      const top = await sql(`SELECT product_title title, COUNT(*)::int n, SUM(price_cents)::int rev FROM orders WHERE status IN ${PAID} GROUP BY 1 ORDER BY rev DESC LIMIT 5`);
      return res.status(200).json({ ...t, series, top });
    }
    if (r === 'orders') {
      const rows = await sql(`SELECT o.id,o.code,o.product_title,o.price_cents,o.discount_cents,o.coupon_code,o.aff_code,o.name,o.whatsapp,o.email,o.cpf,o.status,o.notes,o.mp_payment_id,o.receipt_mime,
        (o.receipt_data IS NOT NULL) AS has_receipt,o.created_at,o.paid_at,
        (SELECT string_agg(d.delivery_link, E'\\n') FROM products d WHERE d.id IN (o.product_id,o.bump_id) AND d.delivery_link<>'') AS delivery_links
        FROM orders o ORDER BY o.id DESC LIMIT 2000`);
      return res.status(200).json(rows);
    }
    if (r === 'order' && m === 'POST') {
      if (b.status !== undefined) {
        if (!['pending', 'receipt_sent', 'paid', 'delivered', 'refunded', 'canceled'].includes(b.status)) return res.status(400).json({ error: 'Status inválido' });
        await sql(`UPDATE orders SET status=$1, paid_at=CASE WHEN $1 IN ('paid','delivered') AND paid_at IS NULL THEN now() ELSE paid_at END WHERE id=$2`, [b.status, b.id]);
      }
      if (b.notes !== undefined) await sql('UPDATE orders SET notes=$1 WHERE id=$2', [String(b.notes), b.id]);
      return res.status(200).json({ ok: true });
    }
    if (r === 'order' && m === 'DELETE') { await sql('DELETE FROM orders WHERE id=$1', [req.query.id]); return res.status(200).json({ ok: true }); }
    if (r === 'receipt') {
      const o = (await sql('SELECT receipt_mime,receipt_data FROM orders WHERE id=$1', [req.query.id]))[0];
      if (!o || !o.receipt_data) return res.status(404).end();
      res.setHeader('Content-Type', o.receipt_mime); return res.status(200).send(Buffer.from(o.receipt_data, 'base64'));
    }
    if (r === 'export') {
      const rows = await sql('SELECT code,created_at,status,product_title,price_cents,discount_cents,coupon_code,aff_code,name,whatsapp,email,cpf FROM orders ORDER BY id DESC');
      const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const head = 'Pedido,Data,Status,Produto,Valor (R$),Desconto (R$),Cupom,Afiliado,Nome,WhatsApp,E-mail,CPF';
      const body = rows.map(o => [o.code, new Date(o.created_at).toISOString(), o.status, o.product_title, (o.price_cents / 100).toFixed(2), (o.discount_cents / 100).toFixed(2), o.coupon_code, o.aff_code, o.name, o.whatsapp, o.email, o.cpf].map(q).join(','));
      res.setHeader('Content-Type', 'text/csv; charset=utf-8'); res.setHeader('Content-Disposition', 'attachment; filename="pedidos.csv"');
      return res.status(200).send('\ufeff' + [head, ...body].join('\n'));
    }

    if (r === 'products' && m === 'GET') return res.status(200).json(await sql('SELECT * FROM products ORDER BY sort DESC, id DESC'));
    if (r === 'product' && m === 'POST') {
      const title = String(b.title || '').trim(); if (!title) return res.status(400).json({ error: 'Informe o título' });
      const v = [title, String(b.description || ''), Math.round(+b.price_cents || 0), Math.round(+b.compare_price_cents || 0), String(b.category || 'Geral'), String(b.cover || ''), String(b.badge || ''),
        String(b.delivery_link || ''), String(b.delivery_note || ''), String(b.details || ''), String(b.benefits || ''), jsonArr(b.faq), jsonArr(b.testimonials), String(b.video_url || ''),
        String(b.card_link || ''), b.bump_product_id ? +b.bump_product_id : null, Math.max(0, +b.guarantee_days || 0), b.active !== false, +b.sort || 0, !!b.sold_out];
      const cols = ['title', 'description', 'price_cents', 'compare_price_cents', 'category', 'cover', 'badge', 'delivery_link', 'delivery_note', 'details', 'benefits', 'faq', 'testimonials', 'video_url', 'card_link', 'bump_product_id', 'guarantee_days', 'active', 'sort', 'sold_out'];
      if (b.id) { await sql(`UPDATE products SET ${cols.map((c, i) => c + '=$' + (i + 1)).join(',')} WHERE id=$${cols.length + 1}`, [...v, b.id]); return res.status(200).json({ ok: true }); }
      let slug = slugify(title); if ((await sql('SELECT 1 FROM products WHERE slug=$1', [slug])).length) slug += '-' + Math.random().toString(36).slice(2, 6);
      const row = await sql(`INSERT INTO products (${cols.join(',')},slug) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(',')},$${cols.length + 1}) RETURNING id`, [...v, slug]);
      return res.status(200).json({ ok: true, id: row[0].id });
    }
    if (r === 'product' && m === 'DELETE') { await sql('DELETE FROM products WHERE id=$1', [req.query.id]); return res.status(200).json({ ok: true }); }

    if (r === 'coupons') return res.status(200).json(await sql('SELECT c.*, p.title AS product_title FROM coupons c LEFT JOIN products p ON p.id=c.product_id ORDER BY c.id DESC'));
    if (r === 'coupon' && m === 'POST') {
      const code = String(b.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, ''); if (!code) return res.status(400).json({ error: 'Informe o código do cupom' });
      const v = [b.type === 'fixed' ? 'fixed' : 'percent', Math.round(+b.value || 0), b.product_id ? +b.product_id : null, b.max_uses ? +b.max_uses : null, b.expires_at || null, b.active !== false];
      if (b.id) await sql('UPDATE coupons SET code=$1,type=$2,value=$3,product_id=$4,max_uses=$5,expires_at=$6,active=$7 WHERE id=$8', [code, ...v, b.id]);
      else { try { await sql('INSERT INTO coupons (code,type,value,product_id,max_uses,expires_at,active) VALUES ($1,$2,$3,$4,$5,$6,$7)', [code, ...v]); } catch { return res.status(400).json({ error: 'Já existe um cupom com esse código.' }); } }
      return res.status(200).json({ ok: true });
    }
    if (r === 'coupon' && m === 'DELETE') { await sql('DELETE FROM coupons WHERE id=$1', [req.query.id]); return res.status(200).json({ ok: true }); }

    if (r === 'affiliates') return res.status(200).json(await sql(`SELECT a.*, COUNT(o.id) FILTER (WHERE o.status IN ${PAID})::int AS sales,
      COALESCE(SUM(o.price_cents) FILTER (WHERE o.status IN ${PAID}),0)::int AS revenue FROM affiliates a LEFT JOIN orders o ON upper(o.aff_code)=upper(a.code) GROUP BY a.id ORDER BY a.id DESC`));
    if (r === 'affiliate' && m === 'POST') {
      const code = String(b.code || slugify(b.name || '')).toUpperCase().replace(/[^A-Z0-9_-]/g, ''); if (!b.name || !code) return res.status(400).json({ error: 'Informe nome e código' });
      const v = [String(b.name), Math.min(100, Math.max(0, +b.commission_percent || 0)), String(b.whatsapp || ''), b.active !== false];
      if (b.id) await sql('UPDATE affiliates SET code=$1,name=$2,commission_percent=$3,whatsapp=$4,active=$5 WHERE id=$6', [code, ...v, b.id]);
      else { try { await sql('INSERT INTO affiliates (code,name,commission_percent,whatsapp,active) VALUES ($1,$2,$3,$4,$5)', [code, ...v]); } catch { return res.status(400).json({ error: 'Já existe um afiliado com esse código.' }); } }
      return res.status(200).json({ ok: true });
    }
    if (r === 'affiliate' && m === 'DELETE') { await sql('DELETE FROM affiliates WHERE id=$1', [req.query.id]); return res.status(200).json({ ok: true }); }

    if (r === 'settings' && m === 'GET') return res.status(200).json(await getSettings(sql));
    if (r === 'settings' && m === 'POST') {
      for (const k of Object.keys(DEFAULTS)) if (b[k] !== undefined) await sql('INSERT INTO settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value', [k, String(b[k])]);
      return res.status(200).json({ ok: true });
    }
    if (r === 'team') return res.status(200).json(await sql('SELECT id,email,name,role,created_at FROM admins ORDER BY id'));
    if (r === 'member' && m === 'POST') {
      const email = String(b.email || '').trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(email) || String(b.password || '').length < 8) return res.status(400).json({ error: 'E-mail válido e senha com 8+ caracteres.' });
      try { await sql('INSERT INTO admins (email,name,pass_hash,role) VALUES ($1,$2,$3,$4)', [email, String(b.name || ''), hashPassword(b.password), b.role === 'owner' ? 'owner' : 'support']); }
      catch { return res.status(400).json({ error: 'Esse e-mail já tem acesso.' }); }
      return res.status(200).json({ ok: true });
    }
    if (r === 'member' && m === 'DELETE') {
      if (+req.query.id === me.id) return res.status(400).json({ error: 'Você não pode remover o seu próprio acesso.' });
      await sql('DELETE FROM admins WHERE id=$1', [req.query.id]); return res.status(200).json({ ok: true });
    }
    res.status(404).json({ error: 'Rota inválida' });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Erro interno' }); }
};
