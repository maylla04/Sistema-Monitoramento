import { Kafka } from "kafkajs";

const kafka = new Kafka({
  clientId: "fog",
  brokers: [process.env.KAFKA_BROKER ?? "localhost:9092"],
});

const producer = kafka.producer();
let conectado = false;

export async function publicar(topico: string, mensagem: object) {
  if (!conectado) {
    await producer.connect();
    conectado = true;
  }
  await producer.send({
    topic: topico,
    messages: [{ value: JSON.stringify(mensagem) }],
  });
}