import * as http from "http";

const PORTA = Number(process.env.SERVIDOR_LOCAL_PORT) || 7000;

export function iniciarServidorLocal(
  obterAnomalias: () => object[],
  obterMedicoes: () => object[],
) {
  const servidor = http.createServer((req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Content-Type", "application/json; charset=utf-8");

    const rota = (req.url ?? "/").split("?")[0].replace(/\/+$/, "") || "/";

    if (req.method === "GET" && rota === "/") {
      res.end(JSON.stringify({ rotas: ["/medicoes", "/anomalias"] }));
      return;
    }

    if (req.method === "GET" && rota === "/medicoes") {
      res.end(JSON.stringify(obterMedicoes()));
      return;
    }

    if (req.method === "GET" && rota === "/anomalias") {
      res.end(JSON.stringify(obterAnomalias()));
      return;
    }

    res.statusCode = 404;
    res.end(JSON.stringify({ erro: "Rota não encontrada" }));
  });

  servidor.listen(PORTA, () => {
    console.log(`SERVIDOR LOCAL em http://localhost:${PORTA}`);
  });
}