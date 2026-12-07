// Diagnóstico (só leitura) dos orçamentos que continuam em Concluído: por que ainda não foram arquivados.
// Repositório público: só contagens e números de orçamento.
import { configFirebase, clienteFirestore } from './firestore-rest.mjs';
import { lerConjuntos, FUNCOES, CONSTANTES, diaBr } from './arquivamento.mjs';
import { carregarRegrasDoSite } from './regras-do-site.mjs';
const regras = carregarRegrasDoSite(FUNCOES, CONSTANTES);
const cli = clienteFirestore(configFirebase());
const { grupos, periodos, fechamentos } = await lerConjuntos(cli);
const cal = regras.montarCalendario(periodos, fechamentos);
const hoje = diaBr(new Date());
const linhas = { semValor: {}, comValor: {} };
let nSem = 0, nCom = 0;
const exemplos = [];
for (const g of grupos) {
  const r = regras.avaliarArquivamentoConjunto(g.lote, g.orcamentos, cal, hoje);
  for (const o of g.orcamentos) {
    if (o.arquivado || o.status !== 'Concluído') continue;
    const sem = regras.arqOrcamentoSemValor(o);
    sem ? nSem++ : nCom++;
    const motivos = r.pendencias.filter(p => p.startsWith(`Orçamento #${o.numero || o.id}:`)).map(p => p.replace(/^[^:]*:\s*/, '').replace(/\(.*$|\d.*$/, '').trim());
    const alvo = sem ? linhas.semValor : linhas.comValor;
    (motivos.length ? motivos : ['pronto (sai na próxima execução)']).forEach(m => { alvo[m] = (alvo[m] || 0) + 1; });
    if (sem && exemplos.length < 30) exemplos.push(`#${o.numero} — ${motivos.join('; ') || 'pronto'}`);
  }
}
console.log(`Em Concluído (ativos): ${nSem + nCom} · sem valor (retorno ao cliente): ${nSem} · com valor: ${nCom}`);
console.log('Sem valor — motivos:'); Object.entries(linhas.semValor).forEach(([m, n]) => console.log(`  ${n}× ${m}`));
console.log('Com valor — motivos:'); Object.entries(linhas.comValor).forEach(([m, n]) => console.log(`  ${n}× ${m}`));
console.log('Sem valor (números):'); exemplos.forEach(e => console.log('  ' + e));
