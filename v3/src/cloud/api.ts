import * as http from "http"; // Importa o módulo para criar o servidor HTTP.
import { lerEventos } from "./persistencia"; // Importa a função responsável por recuperar os eventos armazenados.

// Define a porta da API, permitindo configuração por variável de ambiente.
const PORTA = Number(process.env.API_PORT) || 5000;

// Cria o servidor HTTP responsável por disponibilizar os dados.
const servidor = http.createServer((req, res) => {
  // Libera o acesso do navegador (o Dashboard vai chamar essa API)
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  // Verifica se a solicitação é GET para consultar todos os eventos.
  if (req.method === "GET" && req.url === "/eventos") {
    res.end(JSON.stringify(lerEventos())); // Recupera os eventos armazenados e envia como JSON.
    return;
  }

  // Verifica se a solicitação é GET para consultar o último evento.
  if (req.method === "GET" && req.url === "/eventos/ultimo") {
    const eventos = lerEventos();
    res.end(JSON.stringify(eventos[eventos.length - 1] ?? null)); // Retorna o último evento ou null caso não existam eventos.
    return;
  }

  res.statusCode = 404;
  res.end(JSON.stringify({ erro: "Rota não encontrada" }));
});

// Inicia o servidor da API na porta definida.
servidor.listen(PORTA, () => {
  console.log(`API rodando em http://localhost:${PORTA}`);
});
