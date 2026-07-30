# Guia de Instalação — Painel da Oficina (v2, PostgreSQL)

Esta versão usa **PostgreSQL** como banco de dados e o código organizado em
camadas. O passo a passo abaixo cobre tudo, do zero até o sistema no ar, no seu
servidor Linux com Nginx.

> **Antes de começar, tenha em mãos:**
> - Acesso SSH ao servidor (você já tem)
> - Node.js já instalado (você confirmou)
> - Permissão de administrador (sudo) para instalar o PostgreSQL

---

## Passo 1 — Instalar o PostgreSQL

Conecte no servidor e instale o banco:

```bash
sudo apt update
sudo apt install postgresql postgresql-contrib -y
```

Confirme que está rodando:

```bash
sudo systemctl status postgresql
```

Deve aparecer "active (running)". Pressione `q` para sair.

---

## Passo 2 — Criar o banco e o usuário do banco

Entre no console do PostgreSQL:

```bash
sudo -u postgres psql
```

Cole os comandos abaixo **um por vez** (troque `TROQUE_ESTA_SENHA` por uma senha
forte de sua escolha e guarde-a):

```sql
CREATE DATABASE oficina;
CREATE USER oficina_user WITH ENCRYPTED PASSWORD 'TROQUE_ESTA_SENHA';
GRANT ALL PRIVILEGES ON DATABASE oficina TO oficina_user;
\c oficina
GRANT ALL ON SCHEMA public TO oficina_user;
\q
```

O `\q` sai do console. Pronto — o banco "oficina" existe e o usuário
"oficina_user" tem acesso a ele.

---

## Passo 3 — Enviar os arquivos do sistema

Descompacte o `painel-oficina.zip` no seu computador. Estrutura:

```
oficina/
├── server.js              → só liga o servidor
├── package.json
├── .env.example           → modelo de configuração
├── src/                   → todo o código, organizado por assunto
│   ├── config.js
│   ├── app.js
│   ├── utils.js
│   ├── db/                → conexão e criação do banco
│   ├── middleware/        → autenticação
│   ├── routes/            → endereços da API
│   └── services/          → regras de negócio
├── public/                → o site (frontend)
└── uploads/               → fotos das notas (começa vazia)
```

Envie a pasta `oficina` para o servidor (troque usuário e IP):

```bash
scp -r oficina SEU_USUARIO@IP_DO_SERVIDOR:/home/SEU_USUARIO/
```

(ou use FileZilla para arrastar a pasta.)

---

## Passo 4 — Configurar a conexão (.env)

No servidor, entre na pasta e crie o arquivo de configuração a partir do modelo:

```bash
cd ~/oficina
cp .env.example .env
nano .env
```

Ajuste a linha `DATABASE_URL` com a **mesma senha** que você criou no Passo 2:

```
DATABASE_URL=postgres://oficina_user:TROQUE_ESTA_SENHA@localhost:5432/oficina
```

Salve com `Ctrl+O`, `Enter`, saia com `Ctrl+X`.

> O arquivo `.env` guarda a senha do banco. Ele **nunca** deve ser enviado para o
> GitHub (o `.gitignore` já cuida disso).

---

## Passo 5 — Instalar as dependências e criar as tabelas

```bash
npm install
npm run init-db
```

O `init-db` deve dizer "Banco de dados inicializado com sucesso". Se der erro de
conexão, revise a senha no `.env` (Passo 4).

---

## Passo 6 — Testar

```bash
npm start
```

Deve aparecer "Painel da Oficina rodando na porta 3000". Em outra aba:

```bash
curl http://localhost:3000/api/status
```

Se responder `{"hasUsers":false,...}`, **funcionou!** Pare com `Ctrl+C`.

---

## Passo 7 — Manter rodando 24h (PM2)

```bash
sudo npm install -g pm2
cd ~/oficina
pm2 start server.js --name oficina
pm2 save
pm2 startup
```

O `pm2 startup` imprime outro comando — copie e cole o que ele mandar.

Comandos úteis: `pm2 logs oficina`, `pm2 restart oficina`, `pm2 stop oficina`.

---

## Passo 8 — Publicar com Nginx

```bash
sudo nano /etc/nginx/sites-available/oficina
```

Cole (troque `SEU_DOMINIO_OU_IP`):

```nginx
server {
    listen 80;
    server_name SEU_DOMINIO_OU_IP;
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

Ative:

```bash
sudo ln -s /etc/nginx/sites-available/oficina /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

Acesse `http://SEU_DOMINIO_OU_IP` — a tela de primeiro acesso aparece para você
criar a conta do administrador (que já vira **super**).

---

## Passo 9 (recomendado) — HTTPS

Precisa de um domínio apontando para o servidor:

```bash
sudo apt install certbot python3-certbot-nginx -y
sudo certbot --nginx -d SEU_DOMINIO
```

---

## Manutenção do dia a dia

### Níveis de acesso (papéis)
- **Super**: apaga veículos, lançamentos e usuários; gerencia papéis e senhas. O
  primeiro usuário criado já é super.
- **Normal**: cadastra e edita veículos e lançamentos, mas só apaga
  **lançamentos**.

Gerencie em Configurações → Usuários. **Tenha ao menos dois supers de confiança.**

### Apagar um veículo
Só o super, e o sistema pede para digitar a palavra **CARRO** para confirmar.

### Já tinha uma versão anterior instalada (sem a lista de itens)?
Se você já usava uma versão anterior e tem dados no banco, rode este comando uma
única vez para criar a tabela dos itens de cada manutenção (os lançamentos
antigos continuam funcionando, com o valor que já tinham):

```bash
psql -U oficina_user -h localhost oficina -c "CREATE TABLE IF NOT EXISTS entry_items (id TEXT PRIMARY KEY, entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE, nome TEXT NOT NULL, valor NUMERIC(12,2) NOT NULL DEFAULT 0, ordem INTEGER NOT NULL DEFAULT 0); CREATE INDEX IF NOT EXISTS idx_entry_items_entry ON entry_items(entry_id);"
```

E este, para adicionar a coluna do hodômetro (quilometragem) aos lançamentos:

```bash
psql -U oficina_user -h localhost oficina -c "ALTER TABLE entries ADD COLUMN IF NOT EXISTS hodometro INTEGER;"
```

E estes, para o sino de notificações:

```bash
psql -U oficina_user -h localhost oficina -c "ALTER TABLE users ADD COLUMN IF NOT EXISTS notif_last_seen TIMESTAMPTZ NOT NULL DEFAULT now(); CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, tipo TEXT NOT NULL, mensagem TEXT NOT NULL, ator_id TEXT, ator_nome TEXT, criado_em TIMESTAMPTZ NOT NULL DEFAULT now()); CREATE INDEX IF NOT EXISTS idx_notifications_criado ON notifications(criado_em DESC);"
```

E estes, para a aba de vistoria de veículo:

```bash
psql -U oficina_user -h localhost oficina -c "CREATE TABLE IF NOT EXISTS inspections (id TEXT PRIMARY KEY, vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE, data DATE NOT NULL, observacoes TEXT, criado_por TEXT, criado_em TIMESTAMPTZ NOT NULL DEFAULT now()); CREATE TABLE IF NOT EXISTS inspection_photos (id TEXT PRIMARY KEY, inspection_id TEXT NOT NULL REFERENCES inspections(id) ON DELETE CASCADE, posicao TEXT NOT NULL, arquivo TEXT NOT NULL, criado_em TIMESTAMPTZ NOT NULL DEFAULT now()); CREATE INDEX IF NOT EXISTS idx_inspections_vehicle ON inspections(vehicle_id); CREATE INDEX IF NOT EXISTS idx_inspection_photos_insp ON inspection_photos(inspection_id);"
```

Se está instalando do zero agora, **ignore este passo** — o `npm run init-db` já
cria tudo.

### Backup e restauração (pela interface — recomendado)
Agora dá para fazer backup sem usar o terminal. Entre como **super** e vá em
**Configurações → Backup e restauração**:

- **Exportar backup**: baixa um arquivo `.zip` com todos os dados (usuários,
  veículos, lançamentos) e as fotos das notas. Guarde esse arquivo em local
  seguro (baixe para seu computador, um pendrive, a nuvem, etc.).
- **Restaurar um backup**: escolha um arquivo `.zip` de backup e decida:
  - **Substituir tudo**: apaga os dados atuais e coloca os do backup no lugar.
    Sua própria conta é preservada para você não perder o acesso.
  - **Adicionar (mesclar)**: mantém o que já existe e traz do backup só o que
    faltar (não duplica registros).

Faça backups com regularidade — é a sua proteção contra perda de dados.

### Exportar planilha Excel (.xlsx)
Ainda em **Configurações → Backup e restauração**, o super pode clicar em
**Exportar planilha**. Isso baixa um arquivo `.xlsx` para abrir no Excel ou no
Google Sheets, com três abas:
- **Lançamentos**: uma linha por manutenção (placa, cidade, apelido, data,
  serviço, itens, valor) — com filtro pronto e linha de total.
- **Veículos**: cada carro com o número de manutenções e o total gasto.
- **Resumo por Cidade**: total gasto agrupado por cidade.

A planilha é para consulta e relatórios — diferente do backup `.zip`, ela não
serve para restaurar o sistema (não inclui fotos nem senhas).

### Backup pelo terminal (alternativa avançada)
Se preferir, o backup também pode ser feito direto no servidor, em duas partes
(o banco e as fotos):

```bash
# Banco de dados
pg_dump -U oficina_user -h localhost oficina > backup-oficina-$(date +%Y%m%d).sql

# Fotos
tar -czf backup-fotos-$(date +%Y%m%d).tar.gz uploads
```

Guarde os dois arquivos em local seguro. Para restaurar o banco:
`psql -U oficina_user -h localhost oficina < backup-oficina-DATA.sql`.

### Onde altero as coisas no código?
A organização em camadas facilita alterações futuras:
- Mudar uma **regra** (ex: a palavra "CARRO", quem pode apagar) → arquivos em `src/services/`
- Mudar um **endereço da API** → `src/routes/`
- Mudar **configurações** (porta, tamanho de foto, frase) → `src/config.js`
- Mudar a **aparência** → `public/`

Depois de alterar qualquer arquivo, rode `pm2 restart oficina`.

---

## Resumo (cola rápida)

```bash
# Instalar (uma vez)
sudo apt install postgresql -y
cd ~/oficina && cp .env.example .env && nano .env   # ajustar senha
npm install && npm run init-db

# Rodar sempre
pm2 start server.js --name oficina && pm2 save

# Atualizar após mudar arquivos
pm2 restart oficina

# Backup
pg_dump -U oficina_user -h localhost oficina > backup.sql
tar -czf fotos.tar.gz uploads
```

Travou em algum passo? Me diga a mensagem exata que apareceu que eu te ajudo.
