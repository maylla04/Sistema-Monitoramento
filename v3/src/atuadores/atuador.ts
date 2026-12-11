import * as net from "net";

// Porta onde o Atuador escuta. Dá pra trocar com a variável ATUADOR_PORT.
const PORTA = Number(process.env.ATUADOR_PORT) || 6000;

// O Atuador é o servidor (S) do socket: fica esperando e quem conecta é o
// Fog (C). Cada conexão chega aqui como um "socket".
const servidor = net.createServer((socket) => {
  socket.on("data", (data) => {
    try {
      // O comando chega como JSON, ex: { "edge": "EDGE1", "acao": "LIGAR_IRRIGACAO" }.
      // Aqui assume que vem inteiro de uma vez, o que funciona porque é pequeno.
      const comando = JSON.parse(data.toString("utf8"));
      console.log(`[ATUADOR] ${comando.acao} em ${comando.edge}`);
      socket.write("OK");
    } catch {
      // se não for um JSON válido, responde ERRO
      socket.write("ERRO");
    }
    // fecha a conexão depois de responder. O Fog espera esse fechamento
    // (o evento "end" dele) pra saber que a resposta terminou.
    socket.end();
  });

  // erro de uma conexão não derruba o Atuador, só registra
  socket.on("error", (erro) => {
    console.error("[ATUADOR] erro na conexão:", erro.message);
  });
});

servidor.listen(PORTA, () => {
  console.log(`ATUADOR aguardando comandos na porta ${PORTA}`);
});