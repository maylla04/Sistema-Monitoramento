// Importa os módulos para manipular arquivos e caminhos de diretórios.
import * as fs from "fs";
import * as path from "path";

// Define o caminho da pasta onde os dados serão armazenados.
const pasta = path.join(process.cwd(), "dados");
// Define o arquivo que armazenará os eventos.
const arquivo = path.join(pasta, "eventos.jsonl");

// Salva um novo evento no arquivo de persistência.
export function salvarEvento(evento: object) {
  fs.mkdirSync(pasta, { recursive: true }); // Cria a pasta caso ela ainda não exista.
  fs.appendFileSync(arquivo, JSON.stringify(evento) + "\n"); // Converte o evento para JSON e adiciona ao final do arquivo.
}

// Recupera todos os eventos armazenados no arquivo.
export function lerEventos(): object[] {
  if (!fs.existsSync(arquivo)) return [];
  return fs
    .readFileSync(arquivo, "utf8") // Lê todo o conteúdo do arquivo como texto
    .split("\n") // Separa os eventos utilizando as quebras de linha.
    .filter((linha) => linha.trim() !== "") // Remove linhas vazias.
    .map((linha) => JSON.parse(linha)); // Converte cada linha JSON novamente em objeto.
}
