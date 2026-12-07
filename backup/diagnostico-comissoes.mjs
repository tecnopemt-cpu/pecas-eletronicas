// Diagnóstico (só leitura) de lançamentos de comissão duplicados. O repositório é público: o registro mostra
// só contagens e números de orçamento, nunca nomes, clientes ou valores por pessoa.
import { configFirebase, clienteFirestore } from './firestore-rest.mjs';
import { desCampos } from './arquivamento.mjs';
const cli = clienteFirestore(configFirebase());
const lista = o => Object.entries(o).map(([id, f]) => ({ id, ...desCampos(f) }));
const [coms, orcs] = await Promise.all([cli.listarDocumentos('comissoes'), cli.listarDocumentos('orcamentos')]);
const C = lista(coms), O = Object.fromEntries(lista(orcs).map(o => [o.id, o]));
const pares = {};
C.forEach(c => { const k = `${c.orcamentoId}|${c.funcionarioId}`; (pares[k] = pares[k] || []).push(c); });
const dup = Object.entries(pares).filter(([, v]) => v.length > 1);
const orcsDup = [...new Set(dup.map(([k]) => k.split('|')[0]))];
const extra = dup.reduce((s, [, v]) => s + v.slice(1).reduce((a, c) => a + (Number(c.valor) || 0), 0), 0);
console.log(`Lançamentos de comissão: ${C.length} · pares orçamento+funcionário: ${Object.keys(pares).length}`);
console.log(`Pares DUPLICADOS: ${dup.length} (em ${orcsDup.length} orçamento(s)) · valor a mais somado nas duplicatas: R$ ${extra.toFixed(2)}`);
orcsDup.slice(0, 40).forEach(id => { const o = O[id] || {}; const d = o.dataFaturamento ? new Date(o.dataFaturamento).toISOString().slice(0, 10) : '-'; console.log(`  orçamento #${o.numero || '?'} · ${o.status || 'sem orçamento'} · faturado ${d} · lançamentos: ${dup.filter(([k]) => k.startsWith(id + '|')).map(([, v]) => v.length).join('/')}`); });
// orçamento com total registrado diferente da soma dos lançamentos
const soma = {}; C.forEach(c => { soma[c.orcamentoId] = (soma[c.orcamentoId] || 0) + (Number(c.valor) || 0); });
const difs = Object.entries(soma).filter(([id, v]) => O[id] && O[id].comissaoTotal != null && Math.abs((Number(O[id].comissaoTotal) || 0) - v) > 0.01);
console.log(`Orçamentos com "comissão total" diferente da soma dos lançamentos: ${difs.length}`);
const orfaos = C.filter(c => !O[c.orcamentoId]).length;
console.log(`Lançamentos de orçamento que não existe mais: ${orfaos}`);
// mesmo número de orçamento em mais de um cartão com comissão (cartão repetido gera comissão duas vezes)
const porNumero = {};
Object.values(O).forEach(o => { if (soma[o.id] > 0) (porNumero[String(o.numero || '').trim()] = porNumero[String(o.numero || '').trim()] || []).push(o); });
const rep = Object.entries(porNumero).filter(([n, v]) => n && v.length > 1);
console.log(`Números de orçamento repetidos em cartões COM comissão: ${rep.length}`);
rep.slice(0, 40).forEach(([n, v]) => console.log(`  #${n}: ${v.length} cartões · ${v.map(o => `${o.status}${o.arquivado ? ' (arquivado)' : ''}, total ${(Number(o.total) || 0).toFixed(2)}, lote ${o.loteId ? 'sim' : 'não'}`).join(' | ')}`));
