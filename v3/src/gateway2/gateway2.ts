import * as net from "net"; // Permite comunicação TCP com sensores e FOG.
import * as path from "path"; // Monta caminhos dos arquivos do projeto.
import * as grpc from "@grpc/grpc-js"; // Permite comunicação com serviços gRPC.
import * as protoLoader from "@grpc/proto-loader"; // Carrega a definição do serviço gRPC.
import { LeituraSensor } from "../modelos/leituraSensor.js"; // Define a estrutura dos dados dos sensores.

// Lista os sensores S4, S5 e S6, com seus endereços e portas de conexão.
const sensores = [
  {
    nome: "S4",
    host: process.env.SENSOR4_HOST || "localhost",
    port: 3004,
  },
  {
    nome: "S5",
    host: process.env.SENSOR5_HOST || "localhost",
    port: 3005,
  },
  {
    nome: "S6",
    host: process.env.SENSOR6_HOST || "localhost",
    port: 3006,
  },
];

// Define o endereço e a porta do servidor gRPC responsável pelo cálculo das médias.
const mediaHost = process.env.MEDIA_HOST || "localhost";
const mediaPort = Number(process.env.MEDIA_PORT) || 50051;

// Localiza o arquivo .proto que descreve os métodos e mensagens do serviço gRPC.
const caminhoProto = path.join(
  process.cwd(),
  "src",
  "calculo",
  "calcularMedia.proto",
);

// Carrega as definições do Proto e configura como os dados serão interpretados.
const definicao = protoLoader.loadSync(caminhoProto, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
});

// Transforma a definição carregada em um pacote utilizável pelo cliente gRPC.
const pacote = grpc.loadPackageDefinition(definicao) as any;

// Cria o cliente gRPC para solicitar o cálculo das médias ao servidor remoto.
const clienteRPC = new pacote.calculo.CalculoService(
  `${mediaHost}:${mediaPort}`,
  grpc.credentials.createInsecure(),
);

// Armazena o histórico das médias calculadas pelo segundo Gateway.
const historico: {
  data: string;
  umidadeMedia: number;
  temperaturaMedia: number;
  incidenciaSolarMedia: number;
}[] = [];

// Identifica o segundo Edge e define a porta TCP utilizada pelo FOG.
const edgeNome = "EDGE2";
const edgePort = 4002;

// Cria um servidor TCP que recebe solicitações do FOG.
const edgeServer = net.createServer((socket: net.Socket) => {
  socket.on("data", (data: Buffer) => {
    if (data.toString("utf8").trim() !== "GET_DATA") {
      return;
    }

    const ultimo = historico[historico.length - 1];

    const resposta = ultimo
      ? { edge: edgeNome, ...ultimo }
      : { edge: edgeNome, semDados: true };

    socket.write(JSON.stringify(resposta));
    socket.end();
  });

  socket.on("error", () => {});
});

// Inicia o servidor TCP na porta 4002, permitindo conexões de outras máquinas.
edgeServer.listen(edgePort, "0.0.0.0", () => {
  console.log(`${edgeNome} aguardando o FOG na porta ${edgePort}`);
});

// Consulta um sensor por TCP  e retorna sua leitura.
function consultarSensor(host: string, port: number): Promise<LeituraSensor> {
  return new Promise((resolve, reject) => {
    const client = net.createConnection({ host, port });
    let dadosRecebidos = "";

    // Estabelece a conexão TCP com o sensor.
    client.on("connect", () => {
      console.log(`Conectado ao sensor na porta ${port}`);
      client.write("GET_DATA");
    });

    // Armazena os dados recebidos do sensor.
    client.on("data", (data: Buffer) => {
      dadosRecebidos += data.toString("utf8");
    });

    // Quando a conexão termina, converte o JSON recebido em objeto.
    client.on("end", () => {
      try {
        resolve(JSON.parse(dadosRecebidos));
      } catch (erro) {
        reject(erro);
      }
    });

    client.on("error", (erro) => {
      reject(erro);
    });
  });
}

// Envia as leituras ao microserviço RPC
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

        resolve(medias);
      },
    );
  });
}

// Executa o processo de coleta, cálculo e armazenamento das médias do segundo Edge.
async function coletarDados() {
  console.log("\n==============================");
  console.log("INICIANDO SEGUNDO GATEWAY");
  console.log("==============================");

  try {
    const leituras: LeituraSensor[] = [];

    // Percorre os sensores, consulta cada um e armazena suas leituras.
    for (const sensor of sensores) {
      const leitura = await consultarSensor(sensor.host, sensor.port);

      leituras.push(leitura);

      console.log(
        `${sensor.nome}: temperatura=${leitura.temperatura}°C | ` +
          `umidade=${leitura.umidade}% | ` +
          `solar=${leitura.incidenciaSolar} W/m²`,
      );
    }

    // Solicita ao servidor gRPC o cálculo das médias.
    const medias = await consultarMedia(leituras);

    console.log("Médias do segundo Edge recebidas pelo RPC:");
    console.log(medias);

    // Armazena as médias e a data da coleta no histórico do Edge.
    historico.push({
      data: new Date().toISOString(),
      temperaturaMedia: medias.temperaturaMedia,
      umidadeMedia: medias.umidadeMedia,
      incidenciaSolarMedia: medias.incidenciaSolarMedia,
    });
  } catch (erro) {
    console.error(
      "Erro no segundo Gateway ao consultar sensores ou RPC:",
      erro,
    );
  }
}

coletarDados();
setInterval(() => {
  coletarDados();
}, 5000);
