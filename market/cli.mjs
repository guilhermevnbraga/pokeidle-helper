#!/usr/bin/env node
// PokeIdle Market Analyzer (v2.0): análise de mercado OFFLINE a partir dos CSVs que o jogo exporta.
// Somente lê arquivos locais. Não abre o jogo, não lê a página, não usa a rede, não clica.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { CsvFormatError, parseMarketCsv } from './csv.mjs';
import { loadStore, mergeTrades, pruneOld, saveStore } from './history.mjs';
import { cleanTrades, computeRoutes, DEFAULTS, planWithBalance } from './radar.mjs';
import { buildAlerts, filterNew } from './alerts.mjs';
import { formatAlerts, formatRadar, fmtDate } from './report.mjs';

const HELP = `PokeIdle Market Analyzer 2.0 (offline, somente leitura)

Uso: node market/cli.mjs <comando> [opções]

Comandos:
  import <arquivo.csv...>   lê o(s) CSV(s) exportado(s) pelo jogo e acumula no histórico local
  radar                     Radar RMT Ouro <-> Gema com a taxa realizada na janela
  alerts                    oportunidades e avisos (momento bom/esperar, item fora do consenso, dados velhos)
  status                    resumo do histórico (período, negócios, itens)

Opções:
  --store <arquivo>         histórico (padrão: ~/.pokeidle-market/history.json)
  --file <arquivo.csv>      radar/alerts direto de um CSV, sem usar nem gravar o histórico
  --window <dias>           janela do radar (padrão ${DEFAULTS.windowDays})
  --min-trades <n>          mínimo de negócios por moeda (padrão ${DEFAULTS.minTrades})
  --all-items               inclui itens fora da lista líquida (Fragmentos/Boss Token)
  --gold <n> --gems <n>     simula o melhor caminho com o seu saldo
  --only-new                alerts: mostra só o que ainda não foi avisado hoje (grava no histórico)
  --verbose                 alerts: veredito de todos os itens
  --json                    saída em JSON
  -h, --help                esta ajuda

O CSV é o do botão de exportar da Tabela de preços (aba Tudo, Itens ou Pokémon). O jogo permite 1 export por hora.`;

function parseArgs(argv) {
  const flags = new Set(['all-items', 'only-new', 'verbose', 'json', 'help', 'h']);
  const out = { _: [], opts: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h') out.opts.help = true;
    else if (a.startsWith('--')) {
      const k = a.slice(2);
      if (flags.has(k)) out.opts[k] = true;
      else {
        if (i + 1 >= argv.length) throw new Error(`a opção --${k} precisa de um valor`);
        out.opts[k] = argv[++i];
      }
    } else out._.push(a);
  }
  return out;
}

const num = (v, name, def) => {
  if (v == null) return def;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new Error(`--${name} inválido: ${v}`);
  return n;
};

function readCsvFile(path) {
  try { return parseMarketCsv(readFileSync(path, 'utf8')); } catch (e) {
    if (e instanceof CsvFormatError) throw new Error(`${path}: ${e.message}`);
    throw new Error(`não consegui ler ${path}: ${e.message}`);
  }
}

function analysisInput(opts) {
  const storePath = resolve(opts.store || join(homedir(), '.pokeidle-market', 'history.json'));
  let store = null;
  let trades;
  if (opts.file) trades = readCsvFile(opts.file).trades;
  else {
    store = loadStore(storePath);
    trades = store.trades;
  }
  if (!trades.length) throw new Error(opts.file ? `${opts.file} não tem negócios` : `histórico vazio (${storePath}). Rode: import <arquivo.csv>`);
  const { kept, discarded, endAt } = cleanTrades(trades, { allItems: !!opts['all-items'] });
  return { store, storePath, kept, discarded, endAt };
}

export function run(argv, log = console.log) {
  const { _, opts } = parseArgs(argv);
  const cmd = _[0];
  if (!cmd || opts.help) { log(HELP); return 0; }
  const windowDays = num(opts.window, 'window', DEFAULTS.windowDays);
  const minTrades = num(opts['min-trades'], 'min-trades', DEFAULTS.minTrades);

  if (cmd === 'import') {
    const files = _.slice(1);
    if (!files.length) throw new Error('informe ao menos um arquivo .csv');
    const storePath = resolve(opts.store || join(homedir(), '.pokeidle-market', 'history.json'));
    const store = loadStore(storePath);
    for (const f of files) {
      const parsed = readCsvFile(f);
      const m = mergeTrades(store.trades, parsed.trades);
      store.trades = m.trades;
      store.imports.push({ file: f.split('/').pop(), at: new Date().toISOString(), rows: parsed.trades.length, added: m.added, skipped: parsed.skipped.length });
      log(`${f}: ${parsed.trades.length} negócios lidos (${parsed.locale}, ${parsed.columns} colunas), ${m.added} novos, ${parsed.skipped.length} linhas ignoradas`);
    }
    store.trades = pruneOld(store.trades);
    store.imports = store.imports.slice(-50);
    saveStore(storePath, store);
    log(`Histórico: ${store.trades.length} negócios em ${storePath}`);
    return 0;
  }

  if (cmd === 'status') {
    const storePath = resolve(opts.store || join(homedir(), '.pokeidle-market', 'history.json'));
    const s = loadStore(storePath);
    const items = new Set(s.trades.filter((t) => t.type === 'item').map((t) => t.item));
    const info = { storePath, trades: s.trades.length, from: s.trades[0] && fmtDate(s.trades[0].at), to: s.trades.length && fmtDate(s.trades[s.trades.length - 1].at), items: items.size, imports: s.imports.length };
    log(opts.json ? JSON.stringify(info, null, 2) : `Histórico ${storePath}\n${info.trades} negócios, ${info.items} itens, ${info.from ?? '—'} → ${info.to ?? '—'}, ${info.imports} import(s)`);
    return 0;
  }

  if (cmd === 'radar' || cmd === 'alerts') {
    const { store, storePath, kept, discarded, endAt } = analysisInput(opts);
    const { routes, insufficient } = computeRoutes(kept, { endAt, windowDays, minTrades });
    if (cmd === 'radar') {
      const plan = planWithBalance(routes, { gold: num(opts.gold, 'gold', 0), gems: num(opts.gems, 'gems', 0) });
      log(opts.json ? JSON.stringify({ endAt, windowDays, routes, insufficient, discarded, plan }, null, 2)
        : formatRadar({ routes, insufficient, endAt, discarded, windowDays, plan }));
      return 0;
    }
    const cleanByItem = new Map();
    for (const t of kept) (cleanByItem.get(t.itemId) || cleanByItem.set(t.itemId, []).get(t.itemId)).push(t);
    const res = buildAlerts({ routes, cleanByItem, endAt });
    if (opts['only-new']) {
      if (!store) throw new Error('--only-new precisa do histórico (não combina com --file)');
      store.alertsSeen = store.alertsSeen || {};
      res.alerts = filterNew(res.alerts, store.alertsSeen, endAt);
      saveStore(storePath, store);
    }
    log(opts.json ? JSON.stringify(res, null, 2) : formatAlerts(res, { verbose: !!opts.verbose }));
    return 0;
  }
  throw new Error(`comando desconhecido: ${cmd} (veja --help)`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try { process.exitCode = run(process.argv.slice(2)); } catch (e) {
    console.error(`erro: ${e.message}`);
    process.exitCode = 1;
  }
}
