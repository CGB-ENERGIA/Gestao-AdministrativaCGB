// Servidor local de TESTE: o mesmo site e a mesma API, mas ligados a uma CÓPIA do banco (branch do Neon), nunca à produção.
// Uso: npm run dev:teste   → abre em http://localhost:3001
//   .env        continua com a produção (e as chaves do Gerenciador, que são só leitura de lá para cá)
//   .env.teste  tem só DATABASE_URL = endereço do branch de teste no Neon (substitui o do .env)
// Trava: se o endereço do teste apontar para o mesmo servidor do banco de produção, o servidor não sobe.
import { readFileSync, existsSync } from "node:fs";

const host = u => { try { return new URL(String(u || "").trim().replace(/^["']|["']$/g, "")).hostname.replace("-pooler", ""); } catch { return ""; } };
const raiz = new URL("../", import.meta.url);
if (!existsSync(new URL(".env.teste", raiz))) { console.error("Falta o arquivo .env.teste com DATABASE_URL do branch de teste do Neon."); process.exit(1); }
const prod = (readFileSync(new URL(".env", raiz), "utf8").match(/^DATABASE_URL=(.*)$/m) || [])[1];
const teste = process.env.DATABASE_URL;
if (!teste || !host(teste)) { console.error("DATABASE_URL do .env.teste está vazio ou inválido."); process.exit(1); }
if (host(teste) === host(prod)) { console.error("PARADO: o .env.teste aponta para o banco de PRODUÇÃO. Use o endereço do branch de teste do Neon."); process.exit(1); }
process.env.PORT = process.env.PORT || "3001";
console.log("Banco de TESTE: " + host(teste) + " (produção: " + host(prod) + ")");
await import("./servidor-local.mjs");
