import * as http from "http";
import * as fs from "fs";
import * as path from "path";

const PORTA = 8080;

const caminhoDashboard = path.join(
  process.cwd(),
  "src",
  "interface",
  "index.html",
);

const servidor = http.createServer((req, res) => {
  if (req.url === "/" || req.url === "/index.html") {
    fs.readFile(caminhoDashboard, (erro, conteudo) => {
      if (erro) {
        res.writeHead(500);
        res.end("Erro ao carregar o Dashboard");
        return;
      }

      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
      });

      res.end(conteudo);
    });

    return;
  }

  res.writeHead(404);
  res.end("Página não encontrada");
});

servidor.listen(PORTA, "0.0.0.0", () => {
  console.log(`Dashboard disponível na porta ${PORTA}`);
});
