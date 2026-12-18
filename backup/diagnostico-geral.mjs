// Diagnóstico geral (SÓ LEITURA) para a análise de melhorias. Mostra apenas contagens e números de
// entrada/orçamento — nada de nomes, CNPJ, valores por pessoa, CPF ou IP (repositório público).
import { configFirebase, clienteFirestore } from './firestore-rest.mjs';
import { desCampos } from './arquivamento.mjs';
const cli = clienteFirestore(configFirebase());
const ler = async c => { try { return Object.entries(await cli.listarDocumentos(c)).map(([id, f]) => ({ id, ...desCampos(f) })); } catch (e) { console.log(`  (${c}: sem acesso — ${e.message?.slice(0, 40)})`); return []; } };
const agora = new Date();
const dias = d => { const t = d ? new Date(d) : null; return t && !isNaN(t) ? (agora - t) / 864e5 : null; };
const diasUteis = d => { const t = d ? new Date(d) : null; if (!t || isNaN(t)) return null; let n = 0; const x = new Date(t); while (x < agora) { x.setDate(x.getDate() + 1); const w = x.getDay(); if (w && w !== 6 && x <= agora) n++; } return n; };
const so = v => String(v || '').replace(/\D/g, '');
const conta = (arr, f) => arr.reduce((m, x) => { const k = f(x); m[k] = (m[k] || 0) + 1; return m; }, {});
const [lotes, orcs, clientes, catalogo, funcs, notifs, configs, codigos, comissoes] = await Promise.all(['lotes', 'orcamentos', 'clientes', 'catalogoPecas', 'funcionarios', 'notificacoes', 'config', 'codigosAssinatura', 'comissoes'].map(ler));
console.log(`Documentos: lotes ${lotes.length} · orçamentos ${orcs.length} · clientes ${clientes.length} · catálogo ${catalogo.length} · funcionários ${funcs.length} · notificações ${notifs.length} · config ${configs.length} · códigos ${codigos.length} · comissões ${comissoes.length}`);
const idsCli = new Set(clientes.map(c => c.id)), idsLote = new Set(lotes.map(l => l.id));
const lA = lotes.filter(l => !l.arquivado), oA = orcs.filter(o => !o.arquivado);
console.log('\n== ENTRADAS ativas:', lA.length, JSON.stringify(conta(lA, l => l.status)));
console.log('  sem assinatura de entrada:', lA.filter(l => !l.assinaturaEntrada).length, '· destas há +3 dias:', lA.filter(l => !l.assinaturaEntrada && dias(l.criadoEm) > 3).length);
console.log('  Em análise com prazo (2 dias úteis) vencido:', lA.filter(l => l.status === 'Em análise' && diasUteis(l.criadoEm) > 2).length, '· +10 dias úteis:', lA.filter(l => l.status === 'Em análise' && diasUteis(l.criadoEm) > 10).length);
const orcPorLote = conta(orcs.filter(o => o.loteId), o => o.loteId);
console.log('  ativas sem nenhum orçamento há +5 dias:', lA.filter(l => !orcPorLote[l.id] && dias(l.criadoEm) > 5).length);
console.log('  com NF de remessa:', lotes.filter(l => l.nfRemessa).length, '· cliente inexistente:', lA.filter(l => !idsCli.has(l.clienteId)).length);
console.log('\n== ORÇAMENTOS ativos:', oA.length, JSON.stringify(conta(oA, o => o.status)));
const ultimo = o => { const hs = (o.historico || []).map(h => new Date(h.data)).filter(d => !isNaN(d)); return hs.length ? new Date(Math.max(...hs)) : o.criadoEm; };
for (const st of ['Pendente orçamento', 'Teste', 'Em Análise', 'Aprovado', 'Aprovado/Aguardando pedido', 'Rota']) {
  const l = oA.filter(o => o.status === st), p15 = l.filter(o => dias(ultimo(o)) > 15), p30 = l.filter(o => dias(ultimo(o)) > 30);
  if (l.length) console.log(`  ${st}: ${l.length} · parados +15 dias: ${p15.length} · +30 dias: ${p30.length}${p30.length ? ' (#' + p30.slice(0, 12).map(o => o.numero).join(', #') + ')' : ''}`);
}
console.log('  Concluído sem assinatura de entrega:', oA.filter(o => o.status === 'Concluído' && !o.assinaturaEntrega).length);
console.log('  sem cliente válido:', oA.filter(o => !idsCli.has(o.clienteId)).length, '· loteId inexistente:', oA.filter(o => o.loteId && !idsLote.has(o.loteId)).length, '· sem entrada vinculada:', oA.filter(o => !o.loteId).length);
console.log('  com valor 0:', oA.filter(o => !Number(o.total)).length, '· com desconto:', orcs.filter(o => Number(o.descontoValor) > 0).length, '· com NF retorno:', orcs.filter(o => o.nfRetorno).length);
const numsDup = Object.entries(conta(oA, o => String(o.numero).trim())).filter(([, n]) => n > 1);
console.log('  números repetidos entre ativos:', numsDup.length, numsDup.length ? '(' + numsDup.slice(0, 10).map(([k, n]) => `#${k}×${n}`).join(' ') + ')' : '');
const tamHist = oA.map(o => (o.historico || []).length).sort((a, b) => b - a);
console.log('  histórico: maior', tamHist[0] || 0, 'registros · média', (tamHist.reduce((s, x) => s + x, 0) / (tamHist.length || 1)).toFixed(1));
console.log('\n== CLIENTES:', clientes.length);
const cnpjDup = Object.entries(conta(clientes.filter(c => so(c.cnpj).length >= 11), c => so(c.cnpj))).filter(([, n]) => n > 1);
console.log('  CNPJ/CPF repetido:', cnpjDup.length, 'grupo(s) ·', 'sem CNPJ/CPF:', clientes.filter(c => so(c.cnpj).length < 11).length, '· sem cidade:', clientes.filter(c => !String(c.cidade || '').trim()).length);
const nomeN = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
console.log('  razão social repetida:', Object.values(conta(clientes, c => nomeN(c.razaoSocial || c.nome))).filter(n => n > 1).length, 'grupo(s)');
const usados = new Set([...lotes.map(l => l.clienteId), ...orcs.map(o => o.clienteId)]);
console.log('  sem nenhuma entrada/orçamento:', clientes.filter(c => !usados.has(c.id)).length);
console.log('\n== CATÁLOGO:', catalogo.length, '· código repetido:', Object.values(conta(catalogo.filter(c => String(c.codigo || '').trim()), c => String(c.codigo).trim().toUpperCase())).filter(n => n > 1).length, 'grupo(s) · sem código:', catalogo.filter(c => !String(c.codigo || '').trim()).length, '· sem valor de conserto:', catalogo.filter(c => !Number(c.valorConserto)).length);
console.log('\n== EQUIPE:', JSON.stringify(conta(funcs, f => f.status || (f.ativo === false ? 'bloqueado' : 'ativo'))));
console.log('\n== NOTIFICAÇÕES:', notifs.length, '· não lidas:', notifs.filter(n => !n.lida).length, '· +30 dias:', notifs.filter(n => dias(n.criadoEm || n.em || n.data) > 30).length, '· +90 dias:', notifs.filter(n => dias(n.criadoEm || n.em || n.data) > 90).length);
console.log('== CONFIG por tipo:', JSON.stringify(conta(configs, c => c.tipo || 'outro')));
console.log('== CÓDIGOS de assinatura:', codigos.length, '· usados:', codigos.filter(c => c.usado).length, '· expirados sem uso:', codigos.filter(c => !c.usado && c.expiraEm && new Date(c.expiraEm) < agora).length);
// assinaturas da avaliação (só contagens)
try {
  const [tri, pubs] = await Promise.all(['avaliacoesTrimestrais', 'avaliacoesPublicadas'].map(ler));
  console.log('\n== AVALIAÇÕES: trimestrais', tri.length, '· aguardando assinatura do avaliador:', tri.filter(a => (a.status === 'aprovada' || a.status === 'feedback') && a.aguardandoEnvio === true).length, '· assinadas pelo avaliador:', tri.filter(a => a.assinaturaAvaliador).length, '· enviadas (publicadas):', pubs.length, '· com assinatura do avaliador:', pubs.filter(p => p.assinaturaAvaliador).length, '· assinadas pelo avaliado:', pubs.filter(p => p.assinaturaAvaliado).length);
  const ult = tri.filter(a => a.assinaturaAvaliador).map(a => a.assinaturaAvaliador.em).sort().slice(-1)[0];
  console.log('  última assinatura de avaliador:', ult || '—');
} catch (e) { console.log('avaliações:', e.message); }
