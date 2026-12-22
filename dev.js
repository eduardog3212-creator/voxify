// Servidor local de teste: node dev.js  (usa banco em memória se não houver DATABASE_URL)
const http = require('http'), fs = require('fs'), path = require('path'), url = require('url');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml' };
process.env.ADMIN_SETUP_CODE ||= 'dev-setup'; process.env.SESSION_SECRET ||= 'dev-secret';
http.createServer(async (req, res) => {
  const u = url.parse(req.url, true);
  if (u.pathname.startsWith('/api/')) {
    const h = require('./api/' + u.pathname.slice(5) + '.js');
    let body = ''; for await (const c of req) body += c;
    req.query = u.query; try { req.body = body ? JSON.parse(body) : {}; } catch { req.body = {}; }
    res.status = c => { res.statusCode = c; return res; };
    res.json = o => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
    const send = res.send; res.send = b => res.end(b);
    return h(req, res);
  }
  let p = u.pathname;
  if (p.startsWith('/produto/')) p = '/produto.html'; else if (p.startsWith('/comprar/')) p = '/checkout.html'; else if (p === '/admin') p = '/admin.html'; else if (p === '/pedido') p = '/pedido.html'; else if (p.startsWith('/pagina/')) p = '/pagina.html'; else if (p === '/') p = '/index.html'; else if (p === '/noel') p = '/noel/index.html'; else if (/^\/noel\/(quiz|pedido|admin)$/.test(p)) p += '.html';
  const f = path.join(__dirname, 'public', p);
  if (!f.startsWith(path.join(__dirname, 'public')) || !fs.existsSync(f)) { res.statusCode = 404; return res.end('404'); }
  res.setHeader('Content-Type', types[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(res);
}).listen(3000, () => console.log('http://localhost:3000'));
