# Painel da Oficina — Controle de Manutenção Veicular

Sistema web autohospedado para controle de manutenção de uma frota de veículos,
com login individual por usuário e anexo de fotos das notas fiscais.

## Recursos
- **Login individual**: cada pessoa tem usuário e senha próprios (senhas com hash bcrypt).
- **Veículos**: cadastro com placa, cidade e apelido.
- **Lançamentos**: manutenções com data, serviço, itens, valor e fotos da nota.
- **Fotos**: upload de uma ou mais imagens por lançamento, salvas no servidor,
  visíveis apenas para usuários logados.
- **Resumo**: busca por placa/cidade/apelido, gasto mensal e anual.
- **Gestão de usuários**: adicionar pessoas, redefinir senha, remover acesso.

## Stack
- **Backend**: Node.js + Express
- **Banco de dados**: SQLite (arquivo único, via better-sqlite3) — sem servidor de BD separado
- **Autenticação**: sessões por cookie httpOnly + bcrypt
- **Uploads**: multer (arquivos em disco na pasta `uploads/`)
- **Frontend**: HTML + CSS + JavaScript puro (sem framework, sem build)

## Instalação
Veja o passo a passo detalhado em **GUIA-DE-INSTALACAO.md**.

Resumo:
```bash
npm install
npm run init-db
npm start        # ou: pm2 start server.js --name oficina
```

O sistema sobe na porta `3000` (configurável pela variável de ambiente `PORT`).

## Estrutura
```
server.js      Servidor Express + API + autenticação
init-db.js     Cria o banco SQLite e as tabelas (rodar 1x)
public/        Frontend (index.html, app.js)
data/          Banco de dados (gerado) — FAZER BACKUP
uploads/       Fotos das notas (gerado) — FAZER BACKUP
```

## Segurança
- Todas as rotas de dados exigem autenticação; as fotos em `/uploads` também.
- Senhas nunca são armazenadas em texto — apenas o hash bcrypt.
- Recomenda-se fortemente ativar HTTPS (Certbot/Let's Encrypt) em produção,
  já que o sistema trafega senhas e imagens de documentos.

## Backup
Faça backup regular de `data/` e `uploads/`:
```bash
tar -czf backup-$(date +%Y%m%d).tar.gz data uploads
```
