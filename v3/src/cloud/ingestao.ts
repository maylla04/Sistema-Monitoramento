import { Kafka } from "kafkajs";
import { salvarEvento } from "./persistencia";

const kafka = new Kafka({
  clientId: "ingestao-eventos",
  brokers: [process.env.KAFKA_BROKER ?? "localhost:9092"],
});

const consumer = kafka.consumer({ groupId: "cloud-ingestao" });

async function iniciar() {
  await consumer.connect();
  await consumer.subscribe({ topic: "leituras-sensores", fromBeginning: true });

  console.log("INGESTÃO: aguardando leituras do Kafka...");

  await consumer.run({
    eachMessage: async ({ message }) => {
      const evento = JSON.parse(message.value!.toString());
      console.log("INGESTÃO: evento recebido:", evento);
      salvarEvento(evento);
    },
  });
}

iniciar().catch((erro) => {
  console.error("Erro na ingestão:", erro);
  process.exit(1);
});