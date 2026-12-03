import * as fs from "fs";
import * as path from "path";

const pasta = path.join(process.cwd(), "dados");
const arquivo = path.join(pasta, "eventos.jsonl");

export function salvarEvento(evento: object) {
  fs.mkdirSync(pasta, { recursive: true });
  fs.appendFileSync(arquivo, JSON.stringify(evento) + "\n");
}

export function lerEventos(): object[] {
  if (!fs.existsSync(arquivo)) return [];
  return fs
    .readFileSync(arquivo, "utf8")
    .split("\n")
    .filter((linha) => linha.trim() !== "")
    .map((linha) => JSON.parse(linha));
}