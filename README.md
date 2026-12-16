# Loja online (estilo Kiwify / Hotmart / Kirvano)

Stack: GitHub -> Vercel + banco Neon. Pagamento via Pix (QR Code) com comprovante e entrega pelo WhatsApp.

## Publicar
1. Neon: crie um projeto e copie a connection string.
2. GitHub: suba esta pasta num repositório. Vercel: importe o repositório (Framework: Other).
3. Vercel > Settings > Environment Variables:
   - DATABASE_URL = connection string do Neon
   - ADMIN_SETUP_CODE = um código secreto qualquer (usado só para criar o primeiro acesso)
   - SESSION_SECRET = uma frase longa aleatória (protege o login)
   - MP_ACCESS_TOKEN = Access Token de PRODUÇÃO do Mercado Pago (liga a confirmação automática do Pix; opcional)
4. Deploy. Abra /admin, crie sua conta de administrador (nome, e-mail, senha + o ADMIN_SETUP_CODE).
5. Configurações: nome da loja, chave Pix, favorecido, cidade, WhatsApp. Depois cadastre os produtos.

## Teste local
npm install && npm run dev   (http://localhost:3000, banco em memória; código de setup: dev-setup)
