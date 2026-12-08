// Diagnóstico (só leitura) de um orçamento pelo número: mostra só quais campos de assinatura/foto existem,
// status e datas — nada de nomes, CPF, IP ou imagens (repositório público).
import { configFirebase, clienteFirestore } from './firestore-rest.mjs';
import { desCampos } from './arquivamento.mjs';
const NUM = String(process.env.NUMERO || '').trim();
const cli = clienteFirestore(configFirebase());
const orcs = Object.entries(await cli.listarDocumentos('orcamentos')).map(([id, f]) => ({ id, ...desCampos(f) })).filter(o => String(o.numero).trim() === NUM);
const cods = Object.entries(await cli.listarDocumentos('codigosAssinatura')).map(([id, f]) => ({ id, ...desCampos(f) }));
console.log(`Orçamentos com o número ${NUM}: ${orcs.length}`);
const resumoAss = a => !a ? 'NÃO' : `sim (em ${a.em || a.assinadoEm || '?'}; foto: ${a.foto || a.fotoPecas || a.fotoRegistro ? 'sim' : 'não'}; campos: ${Object.keys(a).filter(k => !/cpf|ip|nome|imagem|assinatura|foto/i.test(k)).join(',')})`;
for (const o of orcs) {
  console.log(`\n— cartão ${o.id.slice(0, 6)}… · status ${o.status} · arquivado ${!!o.arquivado} · teste: ${JSON.stringify(o.teste ? { resultado: o.teste.resultado, status: o.teste.status } : null)}`);
  console.log(`  campos do cartão: ${Object.keys(o).filter(k => /assin|foto|teste|entrega|codigo/i.test(k)).join(', ')}`);
  console.log(`  assinaturaTeste: ${resumoAss(o.assinaturaTeste)}`);
  console.log(`  assinaturaEntrega: ${resumoAss(o.assinaturaEntrega)}`);
  ['fotoTeste', 'fotosTeste', 'fotoEntregaTeste', 'fotoEntrega', 'fotosEntrega'].forEach(k => o[k] !== undefined && console.log(`  ${k}: ${Array.isArray(o[k]) ? o[k].length + ' item(ns)' : typeof o[k]}`));
  cods.filter(c => c.documentoId === o.id).forEach(c => console.log(`  código ${c.id.split('_')[0]}: usado=${!!c.usado} · expira ${c.expiraEm || '?'} · tentativas ${c.tentativas ?? '?'}`));
}
