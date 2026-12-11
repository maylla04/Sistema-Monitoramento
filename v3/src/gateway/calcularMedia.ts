import { LeituraSensor } from "../modelos/leituraSensor.js";
// Importa o modelo que define os dados recebidos dos sensores.

// Recebe uma lista de leituras e calcula a média de cada variável.
export function calcularMedias(leituras: LeituraSensor[]) {
  // Soma as temperaturas de todos os sensores e divide pela quantidade de leituras.
  const temperaturaMedia =
    leituras.reduce((soma, leitura) => soma + leitura.temperatura, 0) /
    leituras.length;

  // Soma os valores de umidade e divide pela quantidade de leituras.
  const umidadeMedia =
    leituras.reduce((soma, leitura) => soma + leitura.umidade, 0) /
    leituras.length;

  // Soma os valores de umidade e divide pela quantidade de leituras.
  const incidenciaSolarMedia =
    leituras.reduce((soma, leitura) => soma + leitura.incidenciaSolar, 0) /
    leituras.length;

  // Exibe no terminal as médias calculadas, arredondadas para números inteiros.
  console.log("Médias calculadas:");
  console.log(`Temperatura: ${Math.round(temperaturaMedia)}°C`);
  console.log(`Umidade: ${Math.round(umidadeMedia)}%`);
  console.log(`Solar: ${Math.round(incidenciaSolarMedia)} W/m²`);

  // Exibe no terminal as médias calculadas, arredondadas para números inteiros.
  return {
    temperaturaMedia: Math.round(temperaturaMedia),
    umidadeMedia: Math.round(umidadeMedia),
    incidenciaSolarMedia: Math.round(incidenciaSolarMedia),
  };
}
