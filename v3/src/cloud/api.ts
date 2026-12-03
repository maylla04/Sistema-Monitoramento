import * as http from "http";
import { lerEventos } from "./persistencia";

const PORTA = Number(process.env.API_PORT) || 5000;

const servidor = http.createServer((req, res) => {
  // Libera o acesso do navegador (o Dashboard vai chamar essa API)
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  if (req.method === "GET" && req.url === "/eventos") {
    res.end(JSON.stringify(lerEventos()));
    return;
  }

  if (req.method === "GET" && req.url === "/eventos/ultimo") {
    const eventos = lerEventos();
    res.end(JSON.stringify(eventos[eventos.length - 1] ?? null));
    return;
  }

  res.statusCode = 404;
  res.end(JSON.stringify({ erro: "Rota não encontrada" }));
});

servidor.listen(PORTA, () => {
  console.log(`API rodando em http://localhost:${PORTA}`);
});