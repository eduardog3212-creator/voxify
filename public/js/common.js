const $ = (s, el = document) => el.querySelector(s);
const brl = c => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function api(path, opts = {}) {
  const r = await fetch(path, { credentials: 'same-origin', ...opts, headers: { 'Content-Type': 'application/json' }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Erro'), { status: r.status });
  return j;
}
function toast(m) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), 2600); }
const SYMBOL = '<svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><path d="M10 14 L24 38" stroke="#fff" stroke-width="9" stroke-linecap="round"/><path d="M24 38 L40 8" stroke="#34E0A1" stroke-width="9" stroke-linecap="round"/></svg>';
let SETTINGS = {};
try { const r = new URLSearchParams(location.search).get('ref'); if (r) localStorage.setItem('ref', r.slice(0, 40)); } catch {}
const getRef = () => { try { return localStorage.getItem('ref') || ''; } catch { return ''; } };
async function loadSettings() {
  const s = SETTINGS = await api('/api/store?r=settings');
  document.documentElement.style.setProperty('--accent', s.accent || '#7c5cff');
  document.querySelectorAll('[data-store]').forEach(e => (e.textContent = s.store_name));
  document.title = (document.title ? document.title + ' · ' : '') + s.store_name;
  if (s.seo_description) { const m = document.createElement('meta'); m.name = 'description'; m.content = s.seo_description; document.head.appendChild(m); }
  initPixels(s); return s;
}
function initPixels(s) {
  if (s.meta_pixel && /^\d+$/.test(s.meta_pixel)) { !function (f, b, e, v, n, t, s) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments) }; if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []; t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s) }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js'); fbq('init', s.meta_pixel); fbq('track', 'PageView'); }
  if (s.ga4 && /^G-[A-Z0-9]+$/i.test(s.ga4)) { const g = document.createElement('script'); g.async = true; g.src = 'https://www.googletagmanager.com/gtag/js?id=' + s.ga4; document.head.appendChild(g); window.dataLayer = window.dataLayer || []; window.gtag = function () { dataLayer.push(arguments) }; gtag('js', new Date()); gtag('config', s.ga4); }
  if (s.tiktok_pixel && /^[A-Z0-9]+$/i.test(s.tiktok_pixel)) { !function (w, d, t) { w.TiktokAnalyticsObject = t; var ttq = w[t] = w[t] || []; ttq.methods = ['page', 'track', 'identify']; ttq.methods.forEach(m => ttq[m] = function () { ttq.push([m].concat([].slice.call(arguments))) }); var e = d.createElement('script'); e.async = !0; e.src = 'https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=' + s.tiktok_pixel + '&lib=' + t; d.head.appendChild(e); ttq.page(); }(window, document, 'ttq'); }
}
// evento: 'view' | 'checkout' | 'lead' | 'pay_info' | 'purchase'
function track(evt, value) {
  const m = { view: ['ViewContent', 'view_item', 'ViewContent'], checkout: ['InitiateCheckout', 'begin_checkout', 'InitiateCheckout'], lead: ['Lead', 'generate_lead', 'SubmitForm'], pay_info: ['AddPaymentInfo', 'add_payment_info', 'AddPaymentInfo'], purchase: ['Purchase', 'purchase', 'CompletePayment'] }[evt]; if (!m) return;
  const v = value ? { value: value / 100, currency: 'BRL' } : {};
  try { window.fbq && fbq('track', m[0], v); window.gtag && gtag('event', m[1], v); window.ttq && ttq.track(m[2], v); } catch {}
}
// Cabeçalho, rodapé e botão flutuante de WhatsApp
function mountChrome(s, opts = {}) {
  const num = (s.whatsapp || '').replace(/\D/g, '');
  const logo = s.logo ? `<img src="${esc(s.logo)}" alt="">` : SYMBOL;
  const h = $('#hdr'); if (h) h.outerHTML = `${s.announce ? `<div class="announce">${esc(s.announce)}</div>` : ''}<header class="top"><div class="wrap"><a class="logo" href="/">${logo}<span>${esc(s.store_name)}</span></a>
    <nav class="nav">${opts.minimal ? '<span class="mut">🔒 Compra segura</span>' : `<a href="/noel">🎄 Vídeo do Noel</a><a href="/pedido">Meu pedido</a>${num ? `<a class="btn ghost sm" target="_blank" rel="noopener" href="https://wa.me/${num}">WhatsApp</a>` : ''}`}</nav></div></header>`;
  const f = $('#ftr'); if (f) f.outerHTML = `<footer><div class="wrap"><div class="flinks"><a href="/pagina/termos">Termos de uso</a><a href="/pagina/privacidade">Privacidade</a><a href="/pagina/garantia">Garantia e reembolso</a><a href="/pedido">Acompanhar pedido</a>${s.instagram ? `<a target="_blank" rel="noopener" href="https://instagram.com/${esc(s.instagram.replace('@', ''))}">Instagram</a>` : ''}${s.support_email ? `<a href="mailto:${esc(s.support_email)}">${esc(s.support_email)}</a>` : ''}</div>
    <div>${esc(s.footer_text) || '© ' + new Date().getFullYear() + ' ' + esc(s.store_name) + '. Todos os direitos reservados.'}</div></div></footer>`;
  if (num && !opts.noFloat) { const a = document.createElement('a'); a.className = 'wafloat'; a.target = '_blank'; a.rel = 'noopener'; a.href = 'https://wa.me/' + num; a.title = 'Falar no WhatsApp'; a.textContent = '💬'; document.body.appendChild(a); }
}
// ---- Pix (BR Code estático) ----
function pixField(id, v) { return id + String(v.length).padStart(2, '0') + v; }
function crc16(str) {
  let crc = 0xFFFF;
  for (let i = 0; i < str.length; i++) { crc ^= str.charCodeAt(i) << 8; for (let j = 0; j < 8; j++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF; }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
const clean = (s, n) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 ]/g, '').toUpperCase().trim().slice(0, n) || 'NA';
function pixPayload({ key, name, city, amountCents, txid }) {
  const acct = pixField('00', 'br.gov.bcb.pix') + pixField('01', key.trim());
  const p = pixField('00', '01') + pixField('01', '11') + pixField('26', acct) + pixField('52', '0000') + pixField('53', '986')
    + pixField('54', (amountCents / 100).toFixed(2)) + pixField('58', 'BR') + pixField('59', clean(name, 25)) + pixField('60', clean(city, 15))
    + pixField('62', pixField('05', clean(txid, 25).replace(/ /g, '') || '***')) + '6304';
  return p + crc16(p);
}
function qrSvg(text) { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 6, margin: 0, scalable: true }); }
// comprime imagem do comprovante antes de enviar
function fileToBase64(file, max = 1600, q = 0.82) {
  return new Promise((resolve, reject) => {
    if (file.type === 'application/pdf') {
      if (file.size > 2.8e6) return reject(new Error('PDF muito grande (máx. 2,8 MB). Envie um print.'));
      const fr = new FileReader(); fr.onload = () => resolve({ mime: file.type, data: fr.result.split(',')[1], blob: file }); return fr.readAsDataURL(file);
    }
    if (!file.type.startsWith('image/')) return reject(new Error('Envie uma imagem (print) ou PDF.'));
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => {
      const m = max, k = Math.min(1, m / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      c.toBlob(b => { const fr = new FileReader(); fr.onload = () => resolve({ mime: 'image/jpeg', data: fr.result.split(',')[1], blob: b }); fr.readAsDataURL(b); }, 'image/jpeg', q);
    };
    img.onerror = () => reject(new Error('Não consegui abrir essa imagem.'));
    img.src = u;
  });
}
const coverHtml = p => `<div class="cover">${p.cover ? `<img src="${esc(p.cover)}" alt="" loading="lazy">` : SYMBOL.replace('<svg', '<svg class="ph"')}${p.sold_out ? '<span class="badge soldout">Esgotado</span>' : p.badge ? `<span class="badge">${esc(p.badge)}</span>` : ''}</div>`;
