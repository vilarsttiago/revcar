# Guia de Instalação — Painel da Oficina

Este guia leva você do zero até o sistema no ar, no seu servidor Linux com Nginx.
Vá com calma e siga na ordem. Cada comando está pronto para copiar e colar.

> **Antes de começar, tenha em mãos:**
> - O IP público do seu servidor (ou o domínio, se já tiver)
> - Acesso SSH (você disse que já tem)
> - Node.js já instalado (você confirmou que sim)

---

## Passo 1 — Enviar os arquivos para o servidor

Descompacte o arquivo `painel-oficina.zip` no seu computador. Você verá esta estrutura:

```
oficina/
├── server.js
├── init-db.js
├── package.json
├── public/
│   ├── index.html
│   └── app.js
├── data/          (fica vazia por enquanto)
└── uploads/       (fica vazia por enquanto)
```

Envie a pasta `oficina` inteira para o servidor. No terminal do **seu computador**
(não do servidor), rode — trocando `SEU_USUARIO` e `IP_DO_SERVIDOR`:

```bash
scp -r oficina SEU_USUARIO@IP_DO_SERVIDOR:/home/SEU_USUARIO/
```

Se preferir, use um programa visual como o FileZilla para arrastar a pasta.

---

## Passo 2 — Instalar as dependências

Agora conecte no servidor via SSH:

```bash
ssh SEU_USUARIO@IP_DO_SERVIDOR
```

Entre na pasta do projeto e instale o que o sistema precisa:

```bash
cd ~/oficina
npm install
```

Isso baixa as 5 bibliotecas que o sistema usa (Express, banco SQLite, etc.).
Pode levar 1-2 minutos. Se aparecerem algumas mensagens amarelas de "warning",
tudo bem — o que importa é não ter erro em vermelho no final.

---

## Passo 3 — Criar o banco de dados

Rode uma única vez:

```bash
npm run init-db
```

Você verá: `Banco de dados criado com sucesso...`. Pronto, o "depósito" está montado.

---

## Passo 4 — Testar se funciona

```bash
npm start
```

Deve aparecer: `Painel da Oficina rodando na porta 3000`.

Em outra aba do terminal (ou pelo navegador, se o servidor tiver interface gráfica),
teste:

```bash
curl http://localhost:3000/api/status
```

Se responder algo como `{"hasUsers":false,"user":null}`, **está funcionando!**

Por enquanto pare o servidor com `Ctrl + C`. No próximo passo faremos ele rodar
sozinho, para sempre.

---

## Passo 5 — Manter o sistema rodando 24h (PM2)

Se você fechar o SSH agora, o sistema para. Para ele rodar sozinho o tempo todo,
use o **PM2** (um "gerente" de programas Node):

```bash
sudo npm install -g pm2
cd ~/oficina
pm2 start server.js --name oficina
pm2 save
pm2 startup
```

O último comando (`pm2 startup`) vai imprimir **outro comando** na tela — copie e
cole exatamente o que ele mandar. Isso faz o sistema voltar sozinho até se o
servidor reiniciar.

Comandos úteis do PM2 para o futuro:
- `pm2 logs oficina` — ver o que está acontecendo
- `pm2 restart oficina` — reiniciar (use após atualizar arquivos)
- `pm2 stop oficina` — parar

---

## Passo 6 — Colocar no ar com Nginx

Agora vamos fazer o Nginx (que você já usa) direcionar as visitas para o sistema.

### 6a. Criar a configuração

Crie um arquivo de configuração novo:

```bash
sudo nano /etc/nginx/sites-available/oficina
```

Cole o conteúdo abaixo. **Troque** `SEU_DOMINIO_OU_IP` pelo seu domínio
(ex: `oficina.seusite.com.br`) ou pelo IP público do servidor:

```nginx
server {
    listen 80;
    server_name SEU_DOMINIO_OU_IP;

    # Limite de upload das fotos (ajuste se precisar de fotos maiores)
    client_max_body_size 12M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Salve com `Ctrl + O`, `Enter`, e saia com `Ctrl + X`.

### 6b. Ativar a configuração

```bash
sudo ln -s /etc/nginx/sites-available/oficina /etc/nginx/sites-enabled/
sudo nginx -t
```

O `nginx -t` testa se está tudo certo. Se disser `syntax is ok` e `test is
successful`, recarregue o Nginx:

```bash
sudo systemctl reload nginx
```

### 6c. Acessar!

Abra no navegador: `http://SEU_DOMINIO_OU_IP`

Você verá a tela de **primeiro acesso**, onde cria a conta do administrador.
A partir daí, é só usar. 🎉

---

## Passo 7 (MUITO recomendado) — Ativar HTTPS (cadeado de segurança)

Como o sistema tem senhas e fotos de documentos, é importante ativar o HTTPS,
que criptografa a conexão. É grátis e automático com o Certbot. Você precisa
de um **domínio** apontando para o servidor (não funciona só com IP).

```bash
sudo apt install certbot python3-certbot-nginx -y
sudo certbot --nginx -d SEU_DOMINIO
```

Responda as perguntas (informe um e-mail, aceite os termos). O Certbot configura
tudo sozinho e renova o certificado automaticamente. Depois disso seu site
abre como `https://SEU_DOMINIO` com o cadeado. ✅

---

## Manutenção do dia a dia

### Onde ficam meus dados?
- **Banco de dados** (usuários, veículos, lançamentos): `~/oficina/data/oficina.db`
- **Fotos das notas**: `~/oficina/uploads/`

### Como fazer backup (importante!)
Copie essas duas coisas de vez em quando. Um jeito rápido:

```bash
cd ~/oficina
tar -czf backup-oficina-$(date +%Y%m%d).tar.gz data uploads
```

Isso cria um arquivo `backup-oficina-DATA.tar.gz`. Guarde-o em local seguro
(baixe para seu computador, por exemplo). Para restaurar, basta descompactar
essas pastas de volta.

### Esqueci a senha do administrador, e sou o único usuário. E agora?
Se houver outra pessoa cadastrada, ela pode redefinir sua senha em
Configurações → Usuários. Se você é o único e travou totalmente, será preciso
mexer no banco manualmente (ou apagar o `data/oficina.db` e recomeçar o cadastro,
perdendo os dados). Por isso: **cadastre ao menos duas pessoas de confiança.**

---

## Resumo dos comandos (cola rápida)

```bash
# Instalar
cd ~/oficina && npm install && npm run init-db

# Rodar sempre
pm2 start server.js --name oficina && pm2 save

# Atualizar depois de trocar arquivos
pm2 restart oficina

# Backup
tar -czf backup-$(date +%Y%m%d).tar.gz data uploads
```

Qualquer passo que travar, me diga exatamente a mensagem que apareceu na tela
que eu te ajudo a resolver.
