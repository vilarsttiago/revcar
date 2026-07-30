// src/services/exportService.js
// Gera uma planilha Excel (.xlsx) com os dados, em abas separadas.

const ExcelJS = require('exceljs');
const db = require('../db');

const AZUL = 'FF1F4E78';
const AZUL_CLARO = 'FFD9E2F3';
const BRANCO = 'FFFFFFFF';

function estilizarCabecalho(row) {
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: BRANCO }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFBFBFBF' } },
      bottom: { style: 'thin', color: { argb: 'FFBFBFBF' } },
      left: { style: 'thin', color: { argb: 'FFBFBFBF' } },
      right: { style: 'thin', color: { argb: 'FFBFBFBF' } },
    };
  });
  row.height = 22;
}

function formatDate(d) {
  if (d instanceof Date) return d.toISOString().slice(0, 10).split('-').reverse().join('/');
  const s = String(d).slice(0, 10);
  const p = s.split('-');
  return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : s;
}

async function buildWorkbook() {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Painel da Oficina';
  wb.created = new Date();

  // Busca os dados com JOIN para trazer placa/cidade junto do lancamento.
  // Os itens vem agregados da tabela entry_items (nome do item).
  const lancamentos = (await db.query(`
    SELECT e.data, v.placa, v.cidade, v.apelido, e.servico,
           COALESCE(string_agg(ei.nome, ', ' ORDER BY ei.ordem), '') AS itens,
           e.hodometro, e.valor
    FROM entries e
    JOIN vehicles v ON v.id = e.vehicle_id
    LEFT JOIN entry_items ei ON ei.entry_id = e.id
    GROUP BY e.id, v.placa, v.cidade, v.apelido, e.servico, e.data, e.hodometro, e.valor
    ORDER BY e.data DESC
  `)).rows;

  const veiculos = (await db.query(`
    SELECT v.placa, v.cidade, v.apelido,
           COALESCE(SUM(e.valor),0) AS total,
           COUNT(e.id) AS qtd
    FROM vehicles v LEFT JOIN entries e ON e.vehicle_id = v.id
    GROUP BY v.id, v.placa, v.cidade, v.apelido
    ORDER BY v.criado_em
  `)).rows;

  // ---------- Aba 1: Lancamentos (principal) ----------
  const wsL = wb.addWorksheet('Lançamentos');
  wsL.columns = [
    { header: 'Placa', key: 'placa', width: 14 },
    { header: 'Cidade', key: 'cidade', width: 22 },
    { header: 'Apelido', key: 'apelido', width: 20 },
    { header: 'Data', key: 'data', width: 14 },
    { header: 'Hodômetro (km)', key: 'hodometro', width: 16 },
    { header: 'Serviço Realizado', key: 'servico', width: 36 },
    { header: 'Itens / Peças', key: 'itens', width: 30 },
    { header: 'Valor (R$)', key: 'valor', width: 16 },
  ];
  estilizarCabecalho(wsL.getRow(1));
  for (const l of lancamentos) {
    const row = wsL.addRow({
      placa: l.placa, cidade: l.cidade, apelido: l.apelido || '',
      data: formatDate(l.data),
      hodometro: (l.hodometro === null || l.hodometro === undefined) ? '' : Number(l.hodometro),
      servico: l.servico, itens: l.itens || '',
      valor: Number(l.valor),
    });
    row.getCell('valor').numFmt = 'R$ #,##0.00';
    row.getCell('hodometro').numFmt = '#,##0';
  }
  // Linha de total
  if (lancamentos.length > 0) {
    const totalRow = wsL.addRow({ servico: 'TOTAL GERAL', valor: lancamentos.reduce((s, l) => s + Number(l.valor), 0) });
    totalRow.getCell('servico').font = { bold: true };
    totalRow.getCell('valor').numFmt = 'R$ #,##0.00';
    totalRow.getCell('valor').font = { bold: true };
    totalRow.eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL_CLARO } };
    });
  }
  wsL.autoFilter = { from: 'A1', to: 'H1' };
  wsL.views = [{ state: 'frozen', ySplit: 1 }];

  // ---------- Aba 2: Veiculos ----------
  const wsV = wb.addWorksheet('Veículos');
  wsV.columns = [
    { header: 'Placa', key: 'placa', width: 14 },
    { header: 'Cidade', key: 'cidade', width: 22 },
    { header: 'Apelido', key: 'apelido', width: 22 },
    { header: 'Nº de Manutenções', key: 'qtd', width: 20 },
    { header: 'Total Gasto (R$)', key: 'total', width: 18 },
  ];
  estilizarCabecalho(wsV.getRow(1));
  for (const v of veiculos) {
    const row = wsV.addRow({
      placa: v.placa, cidade: v.cidade, apelido: v.apelido || '',
      qtd: Number(v.qtd), total: Number(v.total),
    });
    row.getCell('total').numFmt = 'R$ #,##0.00';
  }
  wsV.autoFilter = { from: 'A1', to: 'E1' };
  wsV.views = [{ state: 'frozen', ySplit: 1 }];

  // ---------- Aba 3: Resumo por cidade ----------
  const porCidade = {};
  for (const l of lancamentos) {
    porCidade[l.cidade] = (porCidade[l.cidade] || 0) + Number(l.valor);
  }
  const wsR = wb.addWorksheet('Resumo por Cidade');
  wsR.columns = [
    { header: 'Cidade', key: 'cidade', width: 26 },
    { header: 'Total Gasto (R$)', key: 'total', width: 18 },
  ];
  estilizarCabecalho(wsR.getRow(1));
  Object.keys(porCidade).sort().forEach((cidade) => {
    const row = wsR.addRow({ cidade, total: porCidade[cidade] });
    row.getCell('total').numFmt = 'R$ #,##0.00';
  });

  return wb;
}

// Escreve o xlsx direto no stream de resposta
async function exportToStream(res) {
  const wb = await buildWorkbook();
  await wb.xlsx.write(res);
}

module.exports = { exportToStream, buildWorkbook };
