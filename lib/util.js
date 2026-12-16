const slugify = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'produto';
const TERMS = `1. Sobre a loja\nEsta loja vende produtos digitais. Ao comprar, você declara ter lido e aceitado estes termos.\n\n2. Pagamento e entrega\nO pagamento é feito via Pix. Após enviar o comprovante e a confirmação do pagamento, o acesso ao produto é liberado pelo WhatsApp e na página do seu pedido.\n\n3. Uso do conteúdo\nO conteúdo é para uso pessoal e/ou da sua organização. É proibido revender, redistribuir ou compartilhar os arquivos publicamente.\n\n4. Suporte\nDúvidas e problemas de acesso podem ser resolvidos pelo WhatsApp ou e-mail informados no rodapé.`;
const PRIVACY = `Coletamos apenas os dados necessários para processar seu pedido: nome, WhatsApp, e-mail e, quando solicitado, CPF. Esses dados são usados exclusivamente para identificar sua compra, liberar o acesso e prestar suporte, e não são vendidos a terceiros.\n\nVocê pode solicitar a correção ou exclusão dos seus dados a qualquer momento pelos nossos canais de contato, conforme a LGPD (Lei 13.709/2018).`;
const REFUND = `Você tem 7 dias corridos, a contar da compra, para solicitar o reembolso integral (direito de arrependimento, art. 49 do Código de Defesa do Consumidor). Para pedir, entre em contato pelo WhatsApp ou e-mail da loja informando o número do pedido. O reembolso é feito pelo mesmo meio de pagamento (Pix).`;
const DEFAULTS = {
  store_name: 'Minha Loja', tagline: 'Produtos digitais com entrega rápida', logo: '', accent: '#7c5cff', announce: '',
  hero_title: 'Produtos digitais para você evoluir mais rápido', hero_sub: 'Pague com Pix e receba o acesso direto no seu WhatsApp.', hero_cta: 'Ver produtos',
  whatsapp: '', support_email: '', instagram: '', footer_text: '', seo_description: '',
  pix_key: '', pix_name: '', pix_city: 'BRASIL', require_cpf: '0', checkout_notice: '',
  meta_pixel: '', ga4: '', tiktok_pixel: '', terms: TERMS, privacy: PRIVACY, refund: REFUND,
};
async function getSettings(sql) {
  const s = { ...DEFAULTS };
  (await sql('SELECT key,value FROM settings')).forEach(r => { if (r.key in DEFAULTS) s[r.key] = r.value; });
  s.auto_pix = process.env.MP_ACCESS_TOKEN ? '1' : '0';
  return s;
}
function validCpf(c) {
  c = String(c).replace(/\D/g, ''); if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
  for (let t = 9; t < 11; t++) { let s = 0; for (let i = 0; i < t; i++) s += +c[i] * (t + 1 - i); if (((s * 10) % 11) % 10 !== +c[t]) return false; }
  return true;
}
module.exports = { slugify, DEFAULTS, getSettings, validCpf };
