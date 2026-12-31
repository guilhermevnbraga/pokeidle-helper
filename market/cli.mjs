#!/usr/bin/env node
// Ponto de entrada: sem comparação de caminho, para funcionar em qualquer SO e via symlink/`bin`.
import { run } from './run.mjs';

try {
  process.exitCode = run(process.argv.slice(2));
} catch (e) {
  console.error(`erro: ${e.message}`);
  process.exitCode = 1;
}
