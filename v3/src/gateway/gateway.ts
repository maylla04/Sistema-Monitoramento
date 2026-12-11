//@ts-ignore
import * as net from "net";
import * as http from "http";
import * as fs from "fs";
import * as path from "path";
import { LeituraSensor } from "../modelos/leituraSensor.js";
import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";

// Lista os sensores S1, S2 e S3, com seus endereços IP e portas TCP.
const sensores = [
  {
    nome: "S1",
    host: process.env.SENSOR1_HOST || "localhost",
    port: 3001,
  },
  {
    nome: "S2",
    host: process.env.SENSOR2_HOST || "localhost",
    port: 3002,
  },
  {
    nome: "S3",
    host: process.env.SENSOR3_HOST || "localhost",
    port: 3003,
  },
];

//Preparando um cliente gRPC que se comunica com o servidor RPC na porta 50051.
const mediaHost = process.env.MEDIA_HOST || "localhost";
const mediaPort = Number(process.env.MEDIA_PORT) || 50051;

// Localiza o arquivo Proto que define o serviço de cálculo.
const caminhoProto = path.join(
  process.cwd(),
  "src",
  "calculo",
  "calcularMedia.proto",
);

// Carrega as definições do serviço gRPC.
const definicao = protoLoader.loadSync(caminhoProto, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
});

const pacote = grpc.loadPackageDefinition(definicao) as any;

// Carrega as definições do serviço gRPC.
const clienteRPC = new pacote.calculo.CalculoService(
  `${mediaHost}:${mediaPort}`,
  grpc.credentials.createInsecure(),
);

// Armazena as médias calculadas e a data de cada coleta.
const historico: {
  data: string;
  umidadeMedia: number;
  temperaturaMedia: number;
  incidenciaSolarMedia: number;
}[] = [];

// Define a identificação do primeiro Edge e sua porta de comunicação com o FOG.
const edgeNome = "EDGE1";
const edgePort = 4001;

// Cria o servidor TCP que recebe solicitações do FOG.
const edgeServer = net.createServer((socket: net.Socket) => {
  socket.on("data", (data: Buffer) => {
    if (data.toString("utf8").trim() !== "GET_DATA") {
      return;
    }

    const ultimo = historico[historico.length - 1];

    const resposta = ultimo
      ? { edge: edgeNome, ...ultimo }
      : { edge: edgeNome, semDados: true };

    // Retorna os dados do Edge ao FOG em formato JSON.
    socket.write(JSON.stringify(resposta));
    socket.end();
  });

  socket.on("error", () => {});
});

edgeServer.listen(edgePort, "0.0.0.0", () => {
  console.log(`${edgeNome} aguardando o FOG na porta ${edgePort}`);
});

// Conecta a um sensor por TCP e retorna sua leitura.
function consultarSensor(host: string, port: number): Promise<LeituraSensor> {
  // Cria uma Promise para esperar a resposta do sensor
  return new Promise((resolve, reject) => {
    // Cria a conexão TCP com o sensor
    const client: net.Socket = net.createConnection({
      host,
      port,
    });

    // Guarda os dados recebidos do sensor
    let dadosRecebidos = "";

    // Executado quando a conexão é estabelecida
    client.on("connect", () => {
      console.log(`Conectado ao sensor ${port}`);

      // Envia a requisição para o sensor
      client.write("GET_DATA");
    });

    // Executado quando chegam dados do sensor
    //@ts-ignore
    client.on("data", (data: Buffer) => {
      // Converte os dados para texto e armazena
      dadosRecebidos += data.toString("utf8");
    });

    // Executado quando o sensor termina o envio
    client.on("end", () => {
      try {
        // Converte o JSON recebido em objeto
        const leitura = JSON.parse(dadosRecebidos);

        // Retorna a leitura para quem chamou a função
        resolve(leitura);
      } catch (erro) {
        // Informa que ocorreu um erro
        reject(erro);
      }
    });

    // Captura erros na conexão
    client.on("error", (erro) => {
      reject(erro);
    });
  });
}

// Consulta o serviço remoto de média, enviando as leituras coletadas
// e recebendo o resultado já calculado
function consultarMedia(leituras: LeituraSensor[]): Promise<{
  temperaturaMedia: number;
  umidadeMedia: number;
  incidenciaSolarMedia: number;
}> {
  return new Promise((resolve, reject) => {
    clienteRPC.calcularMedias(
      { leituras },
      (erro: grpc.ServiceError | null, medias: any) => {
        if (erro) {
          reject(erro);
          return;
        }

        console.log("Médias recebidas pelo RPC:", medias);
        resolve(medias);
      },
    );
  });
}

// Agora vamos consultar todos os sensores
async function coletarDados() {
  console.log("\n==============================");
  console.log("INICIANDO COLETA DE DADOS");
  console.log("==============================");

  try {
    const leituras: LeituraSensor[] = [];

    for (const sensor of sensores) {
      const leitura = await consultarSensor(sensor.host, sensor.port);

      leituras.push(leitura);

      console.log(
        `${sensor.nome}: temperatura=${leitura.temperatura}°C | ` +
          `umidade=${leitura.umidade}% | ` +
          `solar=${leitura.incidenciaSolar} W/m²`,
      );
    }

    // Em vez de calcular localmente, consulta o serviço remoto de média
    const medias = await consultarMedia(leituras);

    historico.push({
      data: new Date().toISOString(),
      temperaturaMedia: medias.temperaturaMedia,
      umidadeMedia: medias.umidadeMedia,
      incidenciaSolarMedia: medias.incidenciaSolarMedia,
    });
  } catch (erro) {
    console.error("Erro ao consultar sensores ou serviço de média:", erro);
  }
}
coletarDados();

// Cria um servidor HTTP para a interface
const httpServer = http.createServer((req, res) => {
  // Rota que fornece os dados do histórico
  if (req.url === "/api/dados") {
    // Define que a resposta será um JSON
    res.writeHead(200, {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    });

    // Envia o histórico para a interface
    res.end(JSON.stringify(historico));

    return;
  }

  // Rota para pedir uma nova leitura dos sensores sob demanda
  if (req.url === "/api/coletar" && req.method === "POST") {
    coletarDados().then(() => {
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      });

      res.end(JSON.stringify({ ok: true }));
    });

    return;
  }

  // Rota principal que abre a interface
  if (req.url === "/" || req.url === "/index.html") {
    // Monta o caminho até o arquivo HTML
    const arquivo = path.join(process.cwd(), "src", "interface", "index.html");

    // Lê o arquivo HTML
    fs.readFile(arquivo, (erro, conteudo) => {
      // Verifica se ocorreu algum erro
      if (erro) {
        res.writeHead(500);

        res.end("Erro ao carregar interface");

        return;
      }

      // Define que a resposta será uma página HTML
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
      });

      // Envia o HTML para o navegador
      res.end(conteudo);
    });

    return;
  }

  // Caso a rota não exista, retorna erro 404
  res.writeHead(404);

  res.end("Página não encontrada");
});

// Inicia o servidor HTTP na porta 8080
// "0.0.0.0" garante que a interface fique acessível de outras máquinas da rede,
// não só do próprio localhost
httpServer.listen(8080, "0.0.0.0", () => {
  console.log("Interface disponível em http://localhost:8080");
});
