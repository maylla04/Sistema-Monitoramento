import * as net from "net";
import * as path from "path";
import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import { publicar } from "../intermediario/kafka";
import { iniciarServidorLocal } from "./servidorLocal";

// Os dois Edges que o Fog consulta por socket.
// Usei variável de ambiente pro host porque cada Edge pode estar numa
// máquina diferente, aí não preciso mexer no código pra trocar o IP.
const edges = [
  {
    nome: "EDGE1",
    host: process.env.EDGE1_HOST || "localhost",
    port: 4001,
  },
  {
    nome: "EDGE2",
    host: process.env.EDGE2_HOST || "localhost",
    port: 4002,
  },
];

// de quanto em quanto tempo o Fog coleta (5 segundos)
const INTERVALO = 5000;

// onde estão o serviço de anomalias (gRPC) e o Atuador (socket)
const anomaliasHost = process.env.ANOMALIAS_HOST || "localhost";
const anomaliasPort = Number(process.env.ANOMALIAS_PORT) || 50052;

const atuadorHost = process.env.ATUADOR_HOST || "localhost";
const atuadorPort = Number(process.env.ATUADOR_PORT) || 6000;

// O .proto é o contrato do gRPC (diz quais métodos existem e o formato
// das mensagens). Como uso process.cwd(), preciso rodar o Fog da raiz da v3.
const caminhoProto = path.join(
  process.cwd(),
  "src",
  "anomalias",
  "analiseAnomalias.proto",
);

const definicao = protoLoader.loadSync(caminhoProto, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
});

const pacote = grpc.loadPackageDefinition(definicao) as any;

// Esse cliente é o "stub": é como se o serviço de anomalias fosse um
// objeto local, mas na real cada chamada vai pela rede até ele.
const clienteAnomalias = new pacote.anomalias.AnomaliaService(
  `${anomaliasHost}:${anomaliasPort}`,
  grpc.credentials.createInsecure(),
);

type MediaEdge = {
  edge: string;
  data?: string;
  temperaturaMedia?: number;
  umidadeMedia?: number;
  incidenciaSolarMedia?: number;
  semDados?: boolean;
};

type Anomalia = {
  edge: string;
  tipo: string;
  mensagem: string;
  acao: string;
};

// guardo aqui o que o Servidor Local mostra nas rotas /anomalias e /medicoes
const historicoAnomalias: (Anomalia & { data: string })[] = [];
let ultimasMedicoes: object[] = [];

// Aqui o Fog é o cliente (C) e o Edge é o servidor (S).
// Conecto, mando GET_DATA e espero a média de volta.
function consultarEdge(host: string, port: number): Promise<MediaEdge> {
  return new Promise((resolve, reject) => {
    const client = net.createConnection({ host, port });
    let dadosRecebidos = "";

    // se o Edge não responder em 3 segundos eu desisto
    client.setTimeout(3000, () => {
      client.destroy(new Error("tempo esgotado"));
    });

    client.on("connect", () => {
      client.write("GET_DATA");
    });

    // o TCP pode mandar a resposta em pedaços, então vou juntando tudo
    client.on("data", (data: Buffer) => {
      dadosRecebidos += data.toString("utf8");
    });

    // só quando o Edge fecha a conexão eu tenho o JSON completo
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

// Chamada RPC: mando as médias pro serviço de anomalias e ele devolve
// as anomalias que achou. Parece uma função normal, mas roda em outro lugar.
// O gRPC usa callback, por isso embrulhei numa Promise pra usar await.
function analisarAnomalias(
  medicoes: {
    edge: string;
    temperaturaMedia: number;
    umidadeMedia: number;
    incidenciaSolarMedia: number;
  }[],
): Promise<Anomalia[]> {
  return new Promise((resolve, reject) => {
    clienteAnomalias.analisarAnomalias( //stub
      { medicoes },
      (erro: grpc.ServiceError | null, resposta: any) => {
        if (erro) {
          reject(erro);
          return;
        }

        resolve(resposta.anomalias);
      },
    );
  });
}

// Mesma ideia do consultarEdge, mas pro Atuador: mando o comando em JSON
// e ele responde OK.
function enviarComandoAtuador(anomalia: Anomalia): Promise<string> {
  return new Promise((resolve, reject) => {
    const client = net.createConnection({
      host: atuadorHost,
      port: atuadorPort,
    });
    let resposta = "";

    client.setTimeout(3000, () => {
      client.destroy(new Error("tempo esgotado"));
    });

    client.on("connect", () => {
      client.write(
        JSON.stringify({ edge: anomalia.edge, acao: anomalia.acao }),
      );
    });

    client.on("data", (data: Buffer) => {
      resposta += data.toString("utf8");
    });

    client.on("end", () => resolve(resposta));
    client.on("error", (erro) => reject(erro));
  });
}

// Quando acha anomalia, o Fog reage: mostra no console e manda o comando
// pro Atuador (ex: umidade baixa -> ligar irrigação).
async function acionarGatilho(anomalia: Anomalia) {
  switch (anomalia.acao) {
    case "LIGAR_IRRIGACAO":
      console.log(`[GATILHO] Irrigação LIGADA no ${anomalia.edge}`);
      break;
    case "LIGAR_VENTILACAO":
      console.log(`[GATILHO] Ventilação LIGADA no ${anomalia.edge}`);
      break;
    case "ACIONAR_SOMBREAMENTO":
      console.log(`[GATILHO] Sombreamento ACIONADO no ${anomalia.edge}`);
      break;
    default:
      console.log(`[GATILHO] Ação desconhecida: ${anomalia.acao}`);
  }

  // se o Atuador estiver fora do ar só registro o erro e sigo o ciclo
  try {
    const resposta = await enviarComandoAtuador(anomalia);
    console.log(`[GATILHO] Atuador respondeu: ${resposta}`);
  } catch (erro) {
    console.error(
      "[GATILHO] Atuador indisponível:",
      (erro as Error).message,
    );
  }
}

async function coletarDados() {
  console.log("\n==============================");
  console.log("FOG: INICIANDO COLETA NOS EDGES");
  console.log("==============================");

  // Consulto os dois Edges ao mesmo tempo. Usei allSettled em vez de all
  // porque se um Edge cair eu ainda quero os dados do outro.
  const resultados = await Promise.allSettled(
    edges.map((edge) => consultarEdge(edge.host, edge.port)),
  );

  const medicoes: {
    edge: string;
    temperaturaMedia: number;
    umidadeMedia: number;
    incidenciaSolarMedia: number;
  }[] = [];

  resultados.forEach((resultado, i) => {
    const nome = edges[i].nome;

    // Edge fora do ar ou sem resposta
    if (resultado.status === "rejected") {
      console.error(`${nome} indisponível:`, resultado.reason?.message);
      return;
    }

    const media = resultado.value;

    // Edge no ar, mas ainda não coletou nada dos sensores
    if (media.semDados) {
      console.log(`${nome}: ainda sem dados`);
      return;
    }

    console.log(
      `${nome}: temperatura=${media.temperaturaMedia}°C | ` +
        `umidade=${media.umidadeMedia}% | ` +
        `solar=${media.incidenciaSolarMedia} W/m²`,
    );
    medicoes.push({
      edge: nome,
      temperaturaMedia: media.temperaturaMedia!,
      umidadeMedia: media.umidadeMedia!,
      incidenciaSolarMedia: media.incidenciaSolarMedia!,
    });
  });

  // se nenhum Edge deu dado, não tem o que publicar nem analisar
  if (medicoes.length === 0) {
    return;
  }

  ultimasMedicoes = medicoes;

  // Publico no Kafka (comunicação indireta). O Fog só joga no tópico e
  // não sabe quem vai ler. Deixei num try/catch separado pra, se o Kafka
  // cair, o resto continuar funcionando.
  try {
    await publicar("leituras-sensores", {
      data: new Date().toISOString(),
      medicoes,
    });
    console.log("Leituras publicadas no Kafka.");
  } catch (erro) {
    console.error("Erro ao publicar no Kafka:", erro);
  }

  // Análise de anomalias, também com try/catch próprio
  try {
    const anomalias = await analisarAnomalias(medicoes);

    if (anomalias.length === 0) {
      console.log("Nenhuma anomalia detectada.");
      return;
    }

    for (const anomalia of anomalias) {
      console.log(`ANOMALIA em ${anomalia.edge}: ${anomalia.mensagem}`);

      historicoAnomalias.push({
        ...anomalia,
        data: new Date().toISOString(),
      });

      await acionarGatilho(anomalia);
    }
  } catch (erro) {
    console.error("Erro ao consultar o serviço de anomalias:", erro);
  }
}

// Usei setTimeout em vez de setInterval pro próximo ciclo só começar
// depois que o anterior terminar (senão podia acumular coleta).
async function iniciar() {
  await coletarDados();
  setTimeout(iniciar, INTERVALO);
}

console.log("FOG iniciado");

// Servidor Local: passo funções (e não as variáveis) pra ele sempre
// pegar o valor mais atual
iniciarServidorLocal(
  () => historicoAnomalias,
  () => ultimasMedicoes,
);

iniciar();