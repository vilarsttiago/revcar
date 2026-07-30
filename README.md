# Painel da Oficina — v2 (arquitetura em camadas + PostgreSQL)

Sistema web autohospedado para controle de manutenção de uma frota de veículos,
com login individual, papéis de acesso e fotos das notas fiscais.

## Novidades da v2
- **Banco PostgreSQL** no lugar do SQLite — robusto e escalável.
- **Código organizado em camadas** por responsabilidade, facilitando alterações.
- **Configuração via `.env`** (senha do banco fora do código).
- **Interface responsiva (mobile-friendly)**: no celular, a navegação vai para uma
  barra fixa no rodapé, as tabelas viram cartões legíveis e os formulários se
  empilham em coluna, com campos e botões de toque confortável.

## Recursos
- Login individual (senhas com hash bcrypt).
- Papéis **super** (apaga tudo, gerencia usuários) e **normal** (só apaga lançamentos).
- Confirmação por frase (**CARRO**) ao apagar veículo.
- **Sino de notificações** no topo: avisa quando outra pessoa adiciona/edita/apaga
  algo e quando um hodômetro é registrado menor que o anterior; fica vermelho com
  a contagem de não lidas e cinza quando não há nenhuma.
- **Trava de hodômetro**: um usuário normal não consegue registrar uma km menor
  que a última do veículo (evita erro de digitação); apenas o super pode forçar,
  e nesse caso um alerta é criado no sino.
- **Vistoria de veículo**: aba própria onde você seleciona a placa e registra o
  estado do carro com fotos por posição fixa (frente, traseira, laterais, painel,
  motor, pneus, interior), data e observações. Todos podem registrar.
- Lançamentos com **vários itens/peças** (cada um com seu valor) e **total somado
  automaticamente**; **hodômetro (km)** por manutenção, com aviso da última km
  registrada ao selecionar o veículo; fotos das notas; resumo com busca e gastos
  mensal/anual.
- **Backup e restauração pela interface** (só super): exporta um `.zip` com dados
  e fotos; importa escolhendo entre substituir tudo ou mesclar.
- **Exportar planilha Excel** (só super): gera um `.xlsx` com abas de lançamentos,
  veículos e resumo por cidade, para consulta e relatórios.

## Arquitetura

```
server.js                 Ponto de entrada. Só sobe o servidor.
src/
├── config.js             Configuração central (porta, banco, limites, frase).
├── app.js                Monta o Express e conecta as rotas.
├── utils.js              Funções utilitárias (ids, erros com status HTTP).
├── db/
│   ├── index.js          Conexão com o PostgreSQL (pool). Único ponto de acesso.
│   └── init.js           Cria as tabelas. Rodar com: npm run init-db
├── middleware/
│   └── auth.js           requireAuth e requireSuper.
├── routes/               Endereços da API — recebem o pedido e chamam services.
│   ├── auth.js           status, setup, login, logout
│   ├── users.js          usuários e papéis
│   ├── vehicles.js       veículos
│   ├── entries.js        lançamentos e upload de fotos
│   ├── photos.js         apagar foto individual
│   ├── backup.js         exportar/importar backup (só super)
│   └── helpers.js        wrapper de tratamento de erro
└── services/             Regras de negócio — sem detalhes de HTTP.
    ├── userService.js    autenticação, papéis, proteção do último super
    ├── vehicleService.js veículos + frase de segurança
    ├── entryService.js   lançamentos + total
    ├── photoService.js   fotos (banco + arquivos em disco)
    ├── backupService.js  exportar/importar zip (dados + fotos)
    ├── exportService.js  gerar planilha Excel (.xlsx)
    ├── notificationService.js  notificações (sino) por usuário
    └── inspectionService.js  vistorias (fotos por posição)
public/                   Frontend (index.html, app.js).
uploads/                  Fotos das notas (geradas em uso).
```

### Por que essa separação
- **rotas** só cuidam de "que endereço é este e o que respondo".
- **services** concentram as regras (ex: "só CARRO confirma exclusão").
- **db** isola o banco: trocar de banco no futuro mexe em um lugar só.
- **config** reúne o que muda (porta, frase, limites) num arquivo.

Para alterar uma regra, vá em `src/services/`. Para um endereço novo, em
`src/routes/`. Para configurações, em `src/config.js`.

## Stack
Node.js + Express · PostgreSQL (pg) · bcryptjs · multer · cookie-parser · dotenv.
Frontend em HTML/CSS/JS puro, sem build.

## Instalação
Veja **GUIA-DE-INSTALACAO.md** (passo a passo detalhado, do zero ao ar).

Resumo:
```bash
cp .env.example .env   # ajuste DATABASE_URL
npm install
npm run init-db
npm start
```

## Backup
```bash
pg_dump -U oficina_user -h localhost oficina > backup.sql   # banco
tar -czf fotos.tar.gz uploads                               # fotos
```
