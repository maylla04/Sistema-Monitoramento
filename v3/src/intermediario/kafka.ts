import { Kafka } from "kafkajs";

// Configuração do Kafka. O clientId só identifica quem está conectando (o Fog).
// O endereço do broker vem da variável KAFKA_BROKER; se ela não existir, usa
// localhost:9092. Assim dá pra trocar de máquina sem mexer no código.
const kafka = new Kafka({
  clientId: "fog",
  brokers: [process.env.KAFKA_BROKER ?? "localhost:9092"],
});

// O producer é quem publica as mensagens (o lado "publish" do pub/sub).
const producer = kafka.producer();

// Controla se já conectou, pra só conectar na primeira publicação.
let conectado = false;

// Publica uma mensagem num tópico. O Fog só joga no tópico e não sabe quem vai
// ler: quem assina (a Ingestão) recebe depois. Isso é a comunicação indireta.
// A mensagem vai como texto (JSON.stringify) e quem recebe faz o JSON.parse.
// Se o Kafka estiver fora do ar, essa função dá erro, por isso o Fog chama
// dentro de um try/catch.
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