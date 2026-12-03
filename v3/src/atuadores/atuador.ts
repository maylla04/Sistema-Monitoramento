import * as net from "net";

const PORTA = Number(process.env.ATUADOR_PORT) || 6000;

const servidor = net.createServer((socket) => {
  socket.on("data", (data) => {
    try {
      const comando = JSON.parse(data.toString("utf8"));
      console.log(`[ATUADOR] ${comando.acao} em ${comando.edge}`);
      socket.write("OK");
    } catch {
      socket.write("ERRO");
    }
    socket.end();
  });

  socket.on("error", (erro) => {
    console.error("[ATUADOR] erro na conexão:", erro.message);
  });
});

servidor.listen(PORTA, () => {
  console.log(`ATUADOR aguardando comandos na porta ${PORTA}`);
});