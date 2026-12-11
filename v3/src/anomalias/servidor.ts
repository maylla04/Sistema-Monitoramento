import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import * as path from "path";

// Carrega o contrato .proto, o mesmo arquivo que o Fog usa. É isso que
// garante que as duas pontas concordam no formato das mensagens.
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
const servico = pacote.anomalias.AnomaliaService;

// Valores que definem o que é uma anomalia. Pra testar, dá pra mexer aqui
// (ex: subir umidadeMinima pra 100 e forçar uma anomalia de umidade baixa).
const LIMITES = {
  umidadeMinima: 55,
  temperaturaMaxima: 30,
  incidenciaSolarMaxima: 850,
};

type EstadoAtuadores = {
  irrigacao: boolean;
  ventilacao: boolean;
  sombreamento: boolean;
};

// Guarda se cada atuador está ligado. É uma simulação da versão 2: na versão 3
// quem executa a ação de verdade é o Atuador (porta 6000), comandado pelo Fog.
const estadoAtuadores: EstadoAtuadores = {
  irrigacao: false,
  ventilacao: false,
  sombreamento: false,
};

function acionarAtuador(acao: string, edge: string) {
  switch (acao) {
    case "LIGAR_IRRIGACAO":
      estadoAtuadores.irrigacao = true;
      console.log(`[ATUADOR] ${edge}: válvula de irrigação ABERTA`);
      break;

    case "LIGAR_VENTILACAO":
      estadoAtuadores.ventilacao = true;
      console.log(`[ATUADOR] ${edge}: ventilação LIGADA`);
      break;

    case "ACIONAR_SOMBREAMENTO":
      estadoAtuadores.sombreamento = true;
      console.log(`[ATUADOR] ${edge}: sistema de sombreamento ATIVADO`);
      break;

    default:
      console.log(`[ATUADOR] Comando desconhecido: ${acao}`);
  }
}

// É o método remoto que o Fog chama. O call.request traz o que o Fog enviou
// (as médias dos Edges) e o callback devolve a resposta pra ele.
function analisarAnomalias(call: any, callback: any) {
  const medicoes = call.request.medicoes;

  // sem medição não tem o que analisar, devolve erro de argumento inválido
  if (!medicoes || medicoes.length === 0) {
    callback({
      code: grpc.status.INVALID_ARGUMENT,
      message: "Envie pelo menos uma medição.",
    });
    return;
  }

  const anomalias: {
    edge: string;
    tipo: string;
    mensagem: string;
    acao: string;
  }[] = [];

  // Compara a média de cada Edge com os limites. Cada anomalia sai com a
  // "acao" sugerida, que é o que o Fog usa pra escolher o gatilho.
  for (const medicao of medicoes) {
    if (medicao.umidadeMedia < LIMITES.umidadeMinima) {
      anomalias.push({
        edge: medicao.edge,
        tipo: "UMIDADE_BAIXA",
        mensagem: `Umidade em ${medicao.umidadeMedia}% (mínimo ${LIMITES.umidadeMinima}%)`,
        acao: "LIGAR_IRRIGACAO",
      });
    }

    if (medicao.temperaturaMedia > LIMITES.temperaturaMaxima) {
      anomalias.push({
        edge: medicao.edge,
        tipo: "TEMPERATURA_ALTA",
        mensagem: `Temperatura em ${medicao.temperaturaMedia}°C (máximo ${LIMITES.temperaturaMaxima}°C)`,
        acao: "LIGAR_VENTILACAO",
      });
    }

    if (medicao.incidenciaSolarMedia > LIMITES.incidenciaSolarMaxima) {
      anomalias.push({
        edge: medicao.edge,
        tipo: "RADIACAO_ALTA",
        mensagem: `Incidência solar em ${medicao.incidenciaSolarMedia} W/m² (máximo ${LIMITES.incidenciaSolarMaxima} W/m²)`,
        acao: "ACIONAR_SOMBREAMENTO",
      });
    }
  }

  for (const anomalia of anomalias) {
    acionarAtuador(anomalia.acao, anomalia.edge);
  }

  console.log(
    `Medições recebidas: ${medicoes.length} | Anomalias encontradas: ${anomalias.length}`,
  );
  callback(null, { anomalias });
}

const servidor = new grpc.Server();

// Liga a função ao método do contrato: quando chegar uma chamada
// analisarAnomalias, é essa função que responde.
servidor.addService(servico.service, {
  analisarAnomalias,
});

// 0.0.0.0 aceita conexão de outras máquinas (e não só de localhost), o que
// é necessário pra rodar o serviço numa máquina separada. Sem TLS.
servidor.bindAsync(
  "0.0.0.0:50052",
  grpc.ServerCredentials.createInsecure(),
  (erro, porta) => {
    if (erro) {
      console.error("Erro ao iniciar servidor de anomalias:", erro);
      return;
    }

    console.log(`Servidor RPC de anomalias funcionando na porta ${porta}`);
  },
);