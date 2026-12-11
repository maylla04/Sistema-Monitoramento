// Importa os módulos para criar o servidor HTTP, ler arquivos e montar caminhos.
import * as http from "http";
import * as fs from "fs";
import * as path from "path";

const PORTA = 8080; // Define a porta em que o Dashboard será disponibilizado.

// Monta o caminho até o arquivo HTML do Dashboard.
const caminhoDashboard = path.join(
  process.cwd(),
  "src",
  "interface",
  "index.html",
);

// Cria o servidor HTTP que disponibiliza a página.
const servidor = http.createServer((req, res) => {
  if (req.url === "/" || req.url === "/index.html") {
    // Lê o arquivo HTML do Dashboard.
    fs.readFile(caminhoDashboard, (erro, conteudo) => {
      if (erro) {
        res.writeHead(500);
        res.end("Erro ao carregar o Dashboard");
        return;
      }

      res.writeHead(200, {
        // Informa que a resposta contém um documento HTML.
        "Content-Type": "text/html; charset=utf-8",
      });

      res.end(conteudo); // Envia o conteúdo HTML para o navegador.
    });

    return;
  }

  res.writeHead(404);
  res.end("Página não encontrada");
});

// Inicia o servidor na porta 8080, aceitando conexões de outras máquinas.
servidor.listen(PORTA, "0.0.0.0", () => {
  console.log(`Dashboard disponível na porta ${PORTA}`);
});
