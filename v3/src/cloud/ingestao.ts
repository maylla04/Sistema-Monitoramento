import { Kafka } from "kafkajs";
import { salvarEvento } from "./persistencia";

// Mesma ideia do producer: o endereço do broker vem da variável KAFKA_BROKER
// e, se ela não existir, usa localhost:9092.
const kafka = new Kafka({
  clientId: "ingestao-eventos",
  brokers: [process.env.KAFKA_BROKER ?? "localhost:9092"],
});

// O consumer é quem assina o tópico (o lado "subscribe" do pub/sub).
// O groupId identifica o grupo de consumidores: o Kafka guarda por grupo até
// onde já foi lido, então se a Ingestão cair e voltar, continua de onde parou.
const consumer = kafka.consumer({ groupId: "cloud-ingestao" });

async function iniciar() {
  await consumer.connect();

  // Assina o mesmo tópico em que o Fog publica. O fromBeginning só vale na
  // primeira vez do grupo (quando ainda não tem posição salva): aí lê desde o
  // começo do tópico. Nas próximas, segue de onde parou.
  await consumer.subscribe({ topic: "leituras-sensores", fromBeginning: true });

  console.log("INGESTÃO: aguardando leituras do Kafka...");

  // Roda a cada mensagem que chega. O Fog manda o evento em texto JSON,
  // então aqui volta a virar objeto com o JSON.parse e vai pra persistência.
  await consumer.run({
    eachMessage: async ({ message }) => {
      const evento = JSON.parse(message.value!.toString());
      console.log("INGESTÃO: evento recebido:", evento);
      salvarEvento(evento);
    },
  });
}

// Se não conseguir conectar no Kafka, mostra o erro e encerra o programa
iniciar().catch((erro) => {
  console.error("Erro na ingestão:", erro);
  process.exit(1);
});