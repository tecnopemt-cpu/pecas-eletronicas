// Teste das regras do Firestore no emulador oficial (roda no GitHub Actions: "Testar regras do banco").
// Simula cada tipo de pessoa (master, administrador, funcionário, pendente, bloqueado, conta antiga,
// visitante do link de assinatura, rotina de backup, estranho) e confere o que cada um consegue fazer.
import fs from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';

const DOM = 'acesso.controle-pecas.app';
// o Firebase deixa o e-mail em minúsculas; a ligação com a ficha é pelo uid (contas/<uid> + authUid)
const em = (id, v) => `f-${id}-v${v}@${DOM}`.toLowerCase();
const uid = (id, v) => `uid-${id}-${v}`;
const env = await initializeTestEnvironment({
  projectId: 'demo-controle-pecas',
  firestore: { rules: fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 }
});
const permEditar = { dashboard: 'editar', lotes: 'editar', catalogo: 'editar', clientes: 'editar', orcamentos: 'editar', comissoes: 'editar', funcionarios: 'editar' };
const permFunc = { ...permEditar, funcionarios: 'sem_acesso' };
await env.withSecurityRulesDisabled(async ctx => {
  const db = ctx.firestore();
  const set = (p, d) => db.doc(p).set(d);
  const ficha = async (id, dados, versao = 1) => {
    await set('funcionarios/' + id, { ...dados, authEmail: em(id, versao), authUid: uid(id, versao) });
    for (let v = 1; v <= versao; v++) await set('contas/' + uid(id, v), { funcionarioId: id, email: em(id, v) });
  };
  await ficha('WAL', { nome: 'Walter', perfil: 'master', status: 'ativo', login: 'walter' });
  await ficha('RAI', { nome: 'Raiany', perfil: 'administrador', status: 'ativo', login: 'raiany', permissoes: permEditar });
  await ficha('FUN', { nome: 'Fábio', perfil: 'funcionario', status: 'ativo', login: 'fabio', permissoes: permFunc });
  await ficha('FU2', { nome: 'Fernanda', perfil: 'funcionario', status: 'ativo', login: 'fe', permissoes: permFunc }, 2);
  await ficha('LEG', { nome: 'Legado', ativo: true, login: 'leg' });
  await ficha('TAM', { nome: 'Tamara', perfil: 'administrador', status: 'ativo', login: 'tamara', permissoes: { ...permEditar, beneficios: 'editar' }, beneficiosFechar: true });
  await ficha('BVI', { nome: 'Bia', perfil: 'funcionario', status: 'ativo', login: 'bia', permissoes: { ...permFunc, beneficios: 'visualizar' } });
  await ficha('MVI', { nome: 'Mia', perfil: 'funcionario', status: 'ativo', login: 'mia', permissoes: { ...permFunc, monitoramento: 'visualizar' } });
  await ficha('ASA', { nome: 'Ada', perfil: 'administrador', status: 'ativo', login: 'ada', permissoes: { ...permEditar, monitoramento: 'sem_acesso' } });
  await ficha('AVI', { nome: 'Ari', perfil: 'administrador', status: 'ativo', login: 'ari', permissoes: { ...permEditar, monitoramento: 'visualizar' } });
  await ficha('LGB', { nome: 'Lia', ativo: true, login: 'lia', permissoes: { beneficios: 'editar' } });
  await ficha('BED', { nome: 'Beto', perfil: 'funcionario', status: 'ativo', login: 'beto', permissoes: { ...permFunc, beneficios: 'editar' } });
  await ficha('PEN', { nome: 'Pedro', perfil: 'funcionario', status: 'pendente', login: 'pedro', permissoes: {} });
  await ficha('BLO', { nome: 'Bruno', perfil: 'funcionario', status: 'bloqueado', login: 'bruno' });
  await set('contas/uid-intruso', { funcionarioId: 'WAL', email: 'intruso@gmail.com' });
  await set('loginsPublicos/walter', { email: em('WAL', 1) });
  await set('loginsPublicos/fe', { email: em('FU2', 2) });
  await set('seguranca/backup', { uid: 'uid-backup', email: `backup-x@${DOM}` });
  await set('clientes/C1', { razaoSocial: 'Cliente' });
  await set('lotes/L1', { numero: 1, status: 'Em análise' });
  await set('lotes/L2', { numero: 2, assinaturaEntrada: { nome: 'Já assinou' } });
  await set('orcamentos/O1', { numero: 1, historico: [{ texto: 'criado' }], status: 'Teste' });
  await set('midias/M1', { dados: 'data:image/png;base64,AAA', usos: [] });
  await set('config/cache', { geracao: 1 });
  const em7dias = new Date(Date.now() + 7 * 864e5);
  const cod = (tipo, colecao, docId, campo, codigo, extra = {}) => set(`codigosAssinatura/${tipo}_${docId}`, { tipo, colecao, documentoId: docId, campoAssinatura: campo, codigo, expiraEm: em7dias, tentativas: 0, tentativa: '', tentativaPor: '', confirmado: false, usado: false, ...extra });
  await cod('entrada', 'lotes', 'L1', 'assinaturaEntrada', '0372');
  await cod('teste', 'orcamentos', 'O1', 'assinaturaTeste', '5555');
  await set('lotes/L3', { numero: 3, status: 'Em análise' });
  await cod('entrada', 'lotes', 'L3', 'assinaturaEntrada', '1111', { expiraEm: new Date(Date.now() - 60000) });
  await set('lotes/L4', { numero: 4, status: 'Em análise' });
  await cod('entrada', 'lotes', 'L4', 'assinaturaEntrada', '2222');
  await set('lotes/L5', { numero: 5, status: 'Em análise', codigoAssinaturaEntrada: '123456' }); // link antigo, de 6 dígitos
  await set('orcamentos/O3', { numero: 3, historico: [], status: 'Entregue', codigoAssinaturaEntrega: '654321' });
  await cod('entrega', 'orcamentos', 'O3', 'assinaturaEntrega', '0909');
});
const conta = (id, versao = 1) => env.authenticatedContext(uid(id, versao), { email: em(id, versao), firebase: { sign_in_provider: 'password' } }).firestore();
const como = {
  estranho: env.unauthenticatedContext().firestore(),
  cadastrouSozinho: env.authenticatedContext('uid-x', { email: 'qualquer@gmail.com', firebase: { sign_in_provider: 'password' } }).firestore(),
  semFicha: conta('NAOEXISTE'),
  intruso: env.authenticatedContext('uid-intruso', { email: 'intruso@gmail.com', firebase: { sign_in_provider: 'password' } }).firestore(),
  master: conta('WAL'), admin: conta('RAI'), tamara: conta('TAM'), benVe: conta('BVI'), benEdita: conta('BED'), legadoBen: conta('LGB'), centralVe: conta('MVI'), admSemCentral: conta('ASA'), admVeCentral: conta('AVI'), func: conta('FUN'), legado: conta('LEG'),
  contaAntiga: conta('FU2', 1), contaAtual: conta('FU2', 2),
  pendente: conta('PEN'), bloqueado: conta('BLO'), novo: conta('NOVO'),
  visitante: env.authenticatedContext('uid-anon', { firebase: { sign_in_provider: 'anonymous' } }).firestore(),
  backup: env.authenticatedContext('uid-backup', { email: `backup-x@${DOM}`, firebase: { sign_in_provider: 'password' } }).firestore(),
  backupFalso: env.authenticatedContext('uid-outro', { email: `backup-x@${DOM}`, firebase: { sign_in_provider: 'password' } }).firestore()
};
const fbCompat = (await import('firebase/compat/app')).default;
await import('firebase/compat/firestore');
const FV = fbCompat.firestore.FieldValue;
let ok = 0, falhas = 0;
async function caso(nome, esperado, fn) {
  try { await (esperado ? assertSucceeds(fn()) : assertFails(fn())); ok++; console.log('OK     ' + nome); }
  catch (e) { falhas++; console.log('FALHOU ' + nome + ' — ' + String(e.message || e).replace(/\s+/g, ' ').slice(0, 400)); console.log(`::error::Regra: ${nome}`); }
}
const SIM = true, NAO = false;
// estranhos
await caso('estranho não lê clientes', NAO, () => como.estranho.doc('clientes/C1').get());
await caso('estranho não lê funcionários', NAO, () => como.estranho.doc('funcionarios/WAL').get());
await caso('estranho não grava orçamentos', NAO, () => como.estranho.doc('orcamentos/X').set({ a: 1 }));
await caso('estranho lê o índice de um login (para entrar)', SIM, () => como.estranho.doc('loginsPublicos/walter').get());
await caso('estranho não lista o índice de logins', NAO, () => como.estranho.collection('loginsPublicos').get());
await caso('conta qualquer criada por fora (gmail) não lê nada', NAO, () => como.cadastrouSozinho.doc('clientes/C1').get());
await caso('conta interna sem ficha não lê nada', NAO, () => como.semFicha.doc('clientes/C1').get());
await caso('conta que se "liga" à ficha do master sem ser a conta dela NÃO lê nada', NAO, () => como.intruso.doc('clientes/C1').get());
await caso('estranho NÃO cria ligação de conta para outra pessoa', NAO, () => como.semFicha.doc('contas/uid-outra').set({ funcionarioId: 'WAL' }));
await caso('funcionário lê a própria ligação de conta', SIM, () => como.func.doc('contas/' + uid('FUN', 1)).get());
await caso('funcionário NÃO lê a ligação de outra conta', NAO, () => como.func.doc('contas/' + uid('WAL', 1)).get());
// funcionário ativo
await caso('funcionário lê clientes', SIM, () => como.func.doc('clientes/C1').get());
await caso('funcionário lista orçamentos', SIM, () => como.func.collection('orcamentos').get());
await caso('funcionário grava orçamento', SIM, () => como.func.doc('orcamentos/N1').set({ numero: 9 }));
await caso('funcionário lê a Equipe', SIM, () => como.func.collection('funcionarios').get());
await caso('funcionário edita os próprios dados pessoais', SIM, () => como.func.doc('funcionarios/FUN').update({ telefone: '11999', atualizadoEm: new Date() }));
await caso('funcionário NÃO se promove a master', NAO, () => como.func.doc('funcionarios/FUN').update({ perfil: 'master' }));
await caso('funcionário NÃO muda as próprias permissões', NAO, () => como.func.doc('funcionarios/FUN').update({ permissoes: permEditar }));
await caso('funcionário NÃO muda o próprio % de comissão', NAO, () => como.func.doc('funcionarios/FUN').update({ percentualComissao: 50 }));
await caso('funcionário NÃO edita a ficha de outro', NAO, () => como.func.doc('funcionarios/FU2').update({ telefone: '1' }));
await caso('funcionário NÃO lê a configuração de segurança', NAO, () => como.func.doc('seguranca/backup').get());
await caso('funcionário NÃO troca o índice de login de outro', NAO, () => como.func.doc('loginsPublicos/walter').set({ email: em('FUN', 1) }));
await caso('conta antiga (sem permissões configuradas) mantém acesso', SIM, () => como.legado.collection('clientes').get());
// senha redefinida: a conta anterior perde o acesso
await caso('conta da senha antiga (v1) não lê mais', NAO, () => como.contaAntiga.doc('clientes/C1').get());
await caso('conta atual (v2) lê', SIM, () => como.contaAtual.doc('clientes/C1').get());
await caso('conta da senha antiga vê só a própria ficha (para o sistema avisar)', SIM, () => como.contaAntiga.doc('funcionarios/FU2').get());
await caso('conta da senha antiga NÃO lê a ficha de outro', NAO, () => como.contaAntiga.doc('funcionarios/WAL').get());
// pendente / bloqueado
await caso('pendente vê a própria ficha', SIM, () => como.pendente.doc('funcionarios/PEN').get());
await caso('pendente NÃO lê clientes', NAO, () => como.pendente.doc('clientes/C1').get());
await caso('pendente NÃO lê a ficha de outro', NAO, () => como.pendente.doc('funcionarios/WAL').get());
await caso('pendente NÃO se aprova', NAO, () => como.pendente.doc('funcionarios/PEN').update({ status: 'ativo' }));
await caso('bloqueado NÃO lê nada', NAO, () => como.bloqueado.doc('clientes/C1').get());
// administrador e master
await caso('administrador edita funcionário comum', SIM, () => como.admin.doc('funcionarios/FUN').update({ status: 'bloqueado' }));
await caso('administrador NÃO edita o master', NAO, () => como.admin.doc('funcionarios/WAL').update({ nome: 'x' }));
await caso('administrador NÃO promove ninguém a administrador', NAO, () => como.admin.doc('funcionarios/FU2').update({ perfil: 'administrador' }));
await caso('administrador lê a configuração de segurança (conta do backup)', SIM, () => como.admin.doc('seguranca/backup').get());
await caso('administrador redefine o índice de login de um funcionário', SIM, () => como.admin.doc('loginsPublicos/fe').set({ email: em('FU2', 3) }));
await caso('administrador liga a conta nova de um funcionário', SIM, () => como.admin.doc('contas/uid-FU2-3').set({ funcionarioId: 'FU2', email: em('FU2', 3) }));
await caso('master promove a administrador', SIM, () => como.master.doc('funcionarios/FU2').update({ perfil: 'administrador' }));
await caso('master lê/grava a configuração de segurança', SIM, () => como.master.doc('seguranca/backup').get());
await caso('administrador cria funcionário comum', SIM, () => como.admin.doc('funcionarios/NF1').set({ nome: 'Novo', perfil: 'funcionario', status: 'ativo' }));
await caso('administrador NÃO cria um master', NAO, () => como.admin.doc('funcionarios/NF2').set({ nome: 'Novo', perfil: 'master', status: 'ativo' }));
// cadastro pelo próprio funcionário
const semAcesso = Object.fromEntries(Object.keys(permFunc).map(k => [k, 'sem_acesso']));
const fichaNova = { nome: 'Novo', perfil: 'funcionario', status: 'pendente', authEmail: em('NOVO', 1), authUid: uid('NOVO', 1), permissoes: semAcesso };
const cadastro = (alvo, ficha, extras = b => b) => () => { const b = como.novo.batch(); b.set(como.novo.doc('contas/' + uid('NOVO', 1)), { funcionarioId: alvo, email: em('NOVO', 1) }); b.set(como.novo.doc('funcionarios/' + alvo), ficha); extras(b); return b.commit(); };
await caso('cadastro: confere CPF já cadastrado (antes de ter ficha)', SIM, () => como.novo.doc('cpfs/cpf_x').get());
await caso('cadastro: NÃO nasce ativo', NAO, cadastro('NOVO', { ...fichaNova, status: 'ativo' }));
await caso('cadastro: NÃO nasce com permissões', NAO, cadastro('NOVO', { ...fichaNova, permissoes: permEditar }));
await caso('cadastro: NÃO nasce master', NAO, cadastro('NOVO', { ...fichaNova, perfil: 'master' }));
await caso('cadastro: NÃO liga a conta a outra pessoa', NAO, cadastro('NOVO', { ...fichaNova, authUid: 'uid-outro' }));
await caso('cadastro: NÃO toma um login já existente', NAO, cadastro('NOVO', fichaNova, b => b.set(como.novo.doc('loginsPublicos/walter'), { email: em('NOVO', 1) })));
await caso('cadastro: NÃO aponta login para outra conta', NAO, cadastro('NOVO', fichaNova, b => b.set(como.novo.doc('loginsPublicos/outro'), { email: em('WAL', 1) })));
await caso('cadastro: cria ligação + ficha pendente + índices de login e CPF (num lote)', SIM, cadastro('NOVO', fichaNova, b => { b.set(como.novo.doc('loginsPublicos/novo'), { email: em('NOVO', 1) }); b.set(como.novo.doc('cpfs/cpf_novo'), { funcionarioId: 'NOVO' }); }));
await caso('cadastro: depois de criado, vê só a própria ficha', SIM, () => como.novo.doc('funcionarios/NOVO').get());
await caso('cadastro: NÃO lê dados do sistema', NAO, () => como.novo.doc('clientes/C1').get());
// visitante do link de assinatura
await caso('visitante abre o documento do link', SIM, () => como.visitante.doc('lotes/L1').get());
await caso('visitante NÃO lista entradas', NAO, () => como.visitante.collection('lotes').get());
await caso('visitante abre o cliente do documento', SIM, () => como.visitante.doc('clientes/C1').get());
await caso('visitante NÃO lista clientes', NAO, () => como.visitante.collection('clientes').get());
await caso('visitante NÃO lê funcionários', NAO, () => como.visitante.doc('funcionarios/WAL').get());
await caso('visitante vê uma foto pelo código', SIM, () => como.visitante.doc('midias/M1').get());
await caso('visitante NÃO lista fotos', NAO, () => como.visitante.collection('midias').get());
const tentar = (db, chave, c, uidV = 'uid-anon') => db.doc('codigosAssinatura/' + chave).update({ tentativa: c, tentativas: FV.increment(1), tentativaPor: uidV, tentativaEm: FV.serverTimestamp() });
const confirmar = (db, chave) => db.doc('codigosAssinatura/' + chave).update({ confirmado: true, confirmadoEm: FV.serverTimestamp() });
const assinarLink = (db, col, id, chave, dados) => () => { const b = db.batch(); b.update(db.doc(`${col}/${id}`), dados); b.update(db.doc('codigosAssinatura/' + chave), { usado: true, usadoEm: FV.serverTimestamp() }); return b.commit(); };
const visitante2 = env.authenticatedContext('uid-anon2', { firebase: { sign_in_provider: 'anonymous' } }).firestore();
await caso('código: visitante NÃO lê o código', NAO, () => como.visitante.doc('codigosAssinatura/entrada_L1').get());
await caso('código: visitante NÃO lista códigos', NAO, () => como.visitante.collection('codigosAssinatura').get());
await caso('código: equipe lê o código para enviar ao cliente', SIM, () => como.master.doc('codigosAssinatura/entrada_L1').get());
await caso('código: equipe NÃO gera código de 6 dígitos', NAO, () => como.master.doc('codigosAssinatura/entrada_L5').set({ tipo: 'entrada', colecao: 'lotes', documentoId: 'L5', campoAssinatura: 'assinaturaEntrada', codigo: '123456', expiraEm: new Date(Date.now() + 864e5), tentativas: 0, tentativa: '', tentativaPor: '', confirmado: false, usado: false }));
await caso('código: equipe NÃO gera código sem validade (mais de 7 dias)', NAO, () => como.master.doc('codigosAssinatura/entrada_L5').set({ tipo: 'entrada', colecao: 'lotes', documentoId: 'L5', campoAssinatura: 'assinaturaEntrada', codigo: '0042', expiraEm: new Date(Date.now() + 30 * 864e5), tentativas: 0, tentativa: '', tentativaPor: '', confirmado: false, usado: false }));
await caso('código: equipe gera código de 4 dígitos começando com zero', SIM, () => como.master.doc('codigosAssinatura/entrada_L5').set({ tipo: 'entrada', colecao: 'lotes', documentoId: 'L5', campoAssinatura: 'assinaturaEntrada', codigo: '0042', expiraEm: new Date(Date.now() + 7 * 864e5), tentativas: 0, tentativa: '', tentativaPor: '', confirmado: false, usado: false }));
await caso('código: visitante NÃO gera código', NAO, () => como.visitante.doc('codigosAssinatura/entrada_L5').set({ tipo: 'entrada', colecao: 'lotes', documentoId: 'L5', campoAssinatura: 'assinaturaEntrada', codigo: '0000', expiraEm: new Date(Date.now() + 864e5), tentativas: 0, tentativa: '', tentativaPor: '', confirmado: false, usado: false }));
await caso('link antigo (código de 6 dígitos no documento) NÃO assina mais', NAO, () => como.visitante.doc('lotes/L5').update({ assinaturaEntrada: { nome: 'X' }, atualizadoEm: new Date() }));
await caso('visitante NÃO assina sem acertar o código', NAO, assinarLink(como.visitante, 'lotes', 'L1', 'entrada_L1', { assinaturaEntrada: { nome: 'Cliente' }, atualizadoEm: new Date() }));
await caso('código: tentativa errada é registrada', SIM, () => tentar(como.visitante, 'entrada_L1', '9999'));
await caso('código: com a tentativa errada NÃO confirma', NAO, () => confirmar(como.visitante, 'entrada_L1'));
await caso('código: tentativa precisa ter 4 números', NAO, () => tentar(como.visitante, 'entrada_L1', '372'));
await caso('código: tentativa NÃO pode zerar o contador', NAO, () => como.visitante.doc('codigosAssinatura/entrada_L1').update({ tentativa: '0372', tentativas: 0, tentativaPor: 'uid-anon', tentativaEm: FV.serverTimestamp() }));
await caso('código: NÃO dá para se marcar como confirmado direto', NAO, () => como.visitante.doc('codigosAssinatura/entrada_L1').update({ tentativa: '0372', tentativas: FV.increment(1), tentativaPor: 'uid-anon', tentativaEm: FV.serverTimestamp(), confirmado: true }));
await caso('código: tentativa certa (com zero na frente) é registrada', SIM, () => tentar(como.visitante, 'entrada_L1', '0372'));
await caso('código: outro aparelho NÃO aproveita a tentativa certa', NAO, () => confirmar(visitante2, 'entrada_L1'));
await caso('código: com a tentativa certa, confirma', SIM, () => confirmar(como.visitante, 'entrada_L1'));
await caso('código: quem confirmou pode ver que confirmou (recarregar a página)', SIM, () => como.visitante.doc('codigosAssinatura/entrada_L1').get());
await caso('visitante NÃO assina sem marcar o código como usado', NAO, () => como.visitante.doc('lotes/L1').update({ assinaturaEntrada: { nome: 'Cliente' }, atualizadoEm: new Date() }));
await caso('visitante NÃO troca o status da entrada', NAO, assinarLink(como.visitante, 'lotes', 'L1', 'entrada_L1', { status: 'Concluído' }));
await caso('visitante NÃO sobrescreve assinatura existente', NAO, () => como.visitante.doc('lotes/L2').update({ assinaturaEntrada: { nome: 'Outro' }, atualizadoEm: new Date() }));
await caso('visitante grava a assinatura da entrada (código certo, gasto no mesmo lote)', SIM, assinarLink(como.visitante, 'lotes', 'L1', 'entrada_L1', { assinaturaEntrada: { nome: 'Cliente' }, atualizadoEm: new Date() }));
await caso('código usado NÃO é reutilizado (nova tentativa recusada)', NAO, () => tentar(como.visitante, 'entrada_L1', '0372'));
await caso('código: 3 tentativas erradas', SIM, async () => { await tentar(visitante2, 'entrada_L4', '0001', 'uid-anon2'); await tentar(visitante2, 'entrada_L4', '0002', 'uid-anon2'); return tentar(visitante2, 'entrada_L4', '0003', 'uid-anon2'); });
await caso('código: 4ª tentativa é recusada, mesmo certa', NAO, () => tentar(visitante2, 'entrada_L4', '2222', 'uid-anon2'));
await caso('código vencido: tentativa recusada', NAO, () => tentar(como.visitante, 'entrada_L3', '1111'));
await caso('código: equipe gera novo código (zera as tentativas)', SIM, () => como.master.doc('codigosAssinatura/entrada_L4').set({ tipo: 'entrada', colecao: 'lotes', documentoId: 'L4', campoAssinatura: 'assinaturaEntrada', codigo: '8080', expiraEm: new Date(Date.now() + 7 * 864e5), tentativas: 0, tentativa: '', tentativaPor: '', confirmado: false, usado: false }));
await caso('visitante NÃO apaga o histórico do orçamento', NAO, () => como.visitante.doc('orcamentos/O1').update({ historico: [{ texto: 'só isso' }] }));
await caso('visitante grava a assinatura do teste + 1 registro no histórico (código certo)', SIM, async () => { await tentar(como.visitante, 'teste_O1', '5555'); await confirmar(como.visitante, 'teste_O1'); return assinarLink(como.visitante, 'orcamentos', 'O1', 'teste_O1', { assinaturaTeste: { nome: 'C' }, historico: FV.arrayUnion({ texto: 'assinou' }), atualizadoEm: new Date() })(); });
await caso('entrega: código antigo de 6 dígitos NÃO vale', NAO, () => como.visitante.doc('orcamentos/O3').update({ assinaturaEntrega: { nome: 'C' }, atualizadoEm: new Date() }));
await caso('entrega: visitante assina com o código certo de 4 dígitos', SIM, async () => { await tentar(como.visitante, 'entrega_O3', '0909'); await confirmar(como.visitante, 'entrega_O3'); return assinarLink(como.visitante, 'orcamentos', 'O3', 'entrega_O3', { assinaturaEntrega: { nome: 'C' }, historico: FV.arrayUnion({ texto: 'assinou' }), atualizadoEm: new Date() })(); });
await caso('visitante grava a imagem da assinatura', SIM, () => como.visitante.doc('midias/M2').set({ dados: 'data:image/png;base64,BBB', usos: [] }));
await caso('visitante NÃO troca o conteúdo de uma foto', NAO, () => como.visitante.doc('midias/M1').set({ dados: 'data:image/png;base64,ZZZ', usos: [] }));
// rotina de backup
await caso('backup lê clientes', SIM, () => como.backup.collection('clientes').get());
await caso('backup lista fotos', SIM, () => como.backup.collection('midias').get());
await caso('backup lê funcionários', SIM, () => como.backup.collection('funcionarios').get());
await caso('backup NÃO grava', NAO, () => como.backup.doc('clientes/C1').update({ razaoSocial: 'x' }));
await caso('outra conta com o mesmo e-mail do backup NÃO lê (vale o uid)', NAO, () => como.backupFalso.collection('clientes').get());
// rotina de arquivamento automático (mesma conta): só os campos de arquivamento
const camposArq = { arquivado: true, statusAnterior: 'Concluído', dataArquivamento: '2026-11-21T03:17:00Z', arquivadoPor: 'Arquivamento automático', motivoArquivamento: 'm', arquivamentoAutomatico: true, arquivamentoConjuntoId: 'L1', arquivamentoPeriodo: { inicio: '2026-10-21', fim: '2026-11-20' } };
await caso('arquivamento: rotina arquiva a entrada (só campos de arquivamento + histórico)', SIM, () => como.backup.doc('lotes/L4').update({ ...camposArq, historicoArquivamento: FV.arrayUnion({ acao: 'arquivada' }) }));
await caso('arquivamento: rotina arquiva o orçamento e acrescenta 1 linha ao histórico', SIM, () => como.backup.doc('orcamentos/O3').update({ ...camposArq, historico: FV.arrayUnion({ texto: 'arquivado automaticamente' }) }));
await caso('arquivamento: rotina grava o carimbo de alteração (atualizadoEm) junto', SIM, () => como.backup.doc('orcamentos/O3').update({ arquivado: true, atualizadoEm: FV.serverTimestamp() }));
await caso('arquivamento: rotina reativa a entrada', SIM, () => como.backup.doc('lotes/L4').update({ arquivado: false, dataArquivamento: null, arquivadoPor: null, arquivamentoAutomatico: false, reativadoEm: 'x', reativadoMotivo: 'y' }));
await caso('arquivamento: rotina NÃO muda o status', NAO, () => como.backup.doc('orcamentos/O3').update({ ...camposArq, status: 'Rota' }));
await caso('arquivamento: rotina NÃO mexe na data de faturamento', NAO, () => como.backup.doc('orcamentos/O3').update({ arquivado: true, dataFaturamento: new Date() }));
await caso('arquivamento: rotina NÃO apaga o histórico', NAO, () => como.backup.doc('orcamentos/O3').update({ arquivado: true, historico: [] }));
await caso('arquivamento: rotina NÃO exclui entrada nem orçamento', NAO, () => como.backup.doc('orcamentos/O3').delete());
await caso('arquivamento: rotina NÃO cria documentos', NAO, () => como.backup.doc('orcamentos/NOVO').set({ ...camposArq }));
await caso('arquivamento: rotina NÃO mexe em clientes', NAO, () => como.backup.doc('clientes/C1').update({ arquivado: true }));
await caso('arquivamento: outra conta com o mesmo e-mail NÃO arquiva', NAO, () => como.backupFalso.doc('lotes/L4').update({ arquivado: true }));
await caso('arquivamento: visitante do link NÃO mexe no arquivamento', NAO, () => como.visitante.doc('orcamentos/O3').update({ arquivado: false, motivoArquivamento: 'x' }));
// comissão do parceiro
await env.withSecurityRulesDisabled(async ctx => { const d = ctx.firestore(); await d.doc('parceiros/PA').set({ nome: 'Parceiro', percentualPadrao: 15, indicados: {} }); await d.doc('parceiroFechamentos/PA_2026-09').set({ parceiroId: 'PA', mes: '2026-09', totalComissao: 300, itens: [{ orcamentoId: 'O1', comissao: 300 }], pagamentos: [], ajustes: [], historico: [] }); });
const fechNovo = { parceiroId: 'PA', mes: '2026-10', totalComissao: 150, itens: [], pagamentos: [], ajustes: [], historico: [] };
await caso('parceiro: administrador lê a configuração', SIM, () => como.admin.doc('parceiros/PA').get());
await caso('parceiro: administrador edita percentuais e vínculos', SIM, () => como.admin.doc('parceiros/PA').update({ percentualPadrao: 12 }));
await caso('parceiro: funcionário NÃO lê valores do parceiro', NAO, () => como.func.doc('parceiros/PA').get());
await caso('parceiro: funcionário NÃO edita', NAO, () => como.func.doc('parceiros/PA').update({ percentualPadrao: 50 }));
await caso('parceiro: ninguém apaga a parceria', NAO, () => como.master.doc('parceiros/PA').delete());
await caso('parceiro: funcionário NÃO lê fechamentos', NAO, () => como.func.doc('parceiroFechamentos/PA_2026-09').get());
await caso('parceiro: funcionário NÃO fecha o mês', NAO, () => como.func.doc('parceiroFechamentos/PA_2026-10').set(fechNovo));
await caso('parceiro: administrador fecha o mês', SIM, () => como.admin.doc('parceiroFechamentos/PA_2026-10').set(fechNovo));
await caso('parceiro: Master fecha o mês', SIM, () => como.master.doc('parceiroFechamentos/PA_2026-11').set({ ...fechNovo, mes: '2026-11' }));
await caso('parceiro: o mesmo mês NÃO é fechado duas vezes', NAO, () => como.master.doc('parceiroFechamentos/PA_2026-10').set({ ...fechNovo, totalComissao: 999 }));
await caso('parceiro: fechamento com id diferente de parceiro_mês é recusado', NAO, () => como.master.doc('parceiroFechamentos/OUTRO').set(fechNovo));
await caso('parceiro: Master registra pagamento parcial', SIM, () => como.master.doc('parceiroFechamentos/PA_2026-09').update({ pagamentos: FV.arrayUnion({ valor: 100, forma: 'Pix' }), historico: FV.arrayUnion({ texto: 'pagou' }) }));
await caso('parceiro: administrador NÃO registra pagamento', NAO, () => como.admin.doc('parceiroFechamentos/PA_2026-09').update({ pagamentos: FV.arrayUnion({ valor: 50 }) }));
await caso('parceiro: valores fechados NÃO mudam (só ajuste)', NAO, () => como.master.doc('parceiroFechamentos/PA_2026-09').update({ totalComissao: 1 }));
await caso('parceiro: pagamento registrado NÃO é apagado', NAO, () => como.master.doc('parceiroFechamentos/PA_2026-09').update({ pagamentos: [] }));
await caso('parceiro: Master lança ajuste com motivo', SIM, () => como.master.doc('parceiroFechamentos/PA_2026-09').update({ ajustes: FV.arrayUnion({ valor: -10, motivo: 'correção' }) }));
await caso('parceiro: ninguém apaga fechamento', NAO, () => como.master.doc('parceiroFechamentos/PA_2026-09').delete());
await caso('parceiro: rotina lê para preparar o aviso', SIM, () => como.backup.collection('parceiros').get());
await caso('parceiro: rotina cria o aviso do último dia útil', SIM, () => como.backup.doc('notificacoes/parceiro_PA_2026-10_WAL').set({ funcionarioId: 'WAL', tipo: 'parceiro', texto: 'x', lida: false }));
await caso('parceiro: rotina NÃO cria outro tipo de notificação', NAO, () => como.backup.doc('notificacoes/parceiro_X').set({ funcionarioId: 'WAL', tipo: 'geral', texto: 'x', lida: false }));
await caso('parceiro: rotina NÃO sobrescreve aviso existente', NAO, () => como.backup.doc('notificacoes/parceiro_PA_2026-10_WAL').set({ funcionarioId: 'WAL', tipo: 'parceiro', texto: 'y', lida: false }));
// ---------- benefícios (VR e VT) ----------
await env.withSecurityRulesDisabled(async ctx => { const d = ctx.firestore(); await d.doc('beneficiosFuncionarios/FUN').set({ recebeVR: true, vrDiario: 30 }); await d.doc('beneficiosFechamentos/2026-11').set({ mes: '2026-11', total: 660, linhas: [], versoesAnteriores: [], historico: [{ texto: 'fechado' }] }); });
const fechBen = { mes: '2026-12', total: 990, linhas: [], versoesAnteriores: [], historico: [{ texto: 'fechado' }] };
await caso('benefícios: conta antiga com só Benefícios liberado mantém o acesso antigo à Equipe', SIM, () => como.legadoBen.doc('funcionarios/FUN').update({ cargo: 'Técnico' }));
await caso('benefícios: conta antiga com só Benefícios liberado lê Benefícios', SIM, () => como.legadoBen.doc('beneficiosFuncionarios/FUN').get());
await caso('benefícios: Master lê e edita a configuração', SIM, () => como.master.doc('beneficiosFuncionarios/FUN').update({ vrDiario: 32 }));
await caso('benefícios: Tamara (editar) altera valores individuais', SIM, () => como.tamara.doc('beneficiosFuncionarios/FUN').update({ recebeVT: true, linhas: [{ valor: 5, ida: 1, volta: 1 }] }));
await caso('benefícios: Tamara ajusta o calendário geral', SIM, () => como.tamara.doc('beneficiosCalendario/geral').set({ municipio: 'Arujá/SP', dias: { '2026-12-24': { conta: false } } }));
await caso('benefícios: administradora SEM o módulo na matriz NÃO lê', NAO, () => como.admin.doc('beneficiosFuncionarios/FUN').get());
await caso('benefícios: funcionário sem acesso NÃO lê', NAO, () => como.func.doc('beneficiosFuncionarios/FUN').get());
await caso('benefícios: usuário antigo (sem matriz) NÃO lê', NAO, () => como.legado.doc('beneficiosFechamentos/2026-11').get());
await caso('benefícios: quem só visualiza lê', SIM, () => como.benVe.doc('beneficiosFechamentos/2026-11').get());
await caso('benefícios: quem só visualiza NÃO altera', NAO, () => como.benVe.doc('beneficiosFuncionarios/FUN').update({ vrDiario: 1 }));
await caso('benefícios: quem edita sem "fechar o mês" NÃO fecha', NAO, () => como.benEdita.doc('beneficiosFechamentos/2026-12').set(fechBen));
await caso('benefícios: Tamara fecha o mês', SIM, () => como.tamara.doc('beneficiosFechamentos/2026-12').set(fechBen));
await caso('benefícios: fechamento com id fora de AAAA-MM é recusado', NAO, () => como.master.doc('beneficiosFechamentos/dezembro').set(fechBen));
await caso('benefícios: refazer o mês guardando a versão anterior', SIM, () => como.tamara.doc('beneficiosFechamentos/2026-11').update({ total: 700, versoesAnteriores: FV.arrayUnion({ total: 660 }), historico: FV.arrayUnion({ texto: 'refeito: correção' }) }));
await caso('benefícios: refazer apagando o histórico é recusado', NAO, () => como.tamara.doc('beneficiosFechamentos/2026-11').update({ historico: [] }));
await caso('benefícios: ninguém apaga fechamento nem configuração', NAO, () => como.master.doc('beneficiosFechamentos/2026-11').delete());
await caso('benefícios: ninguém apaga a configuração do funcionário', NAO, () => como.tamara.doc('beneficiosFuncionarios/FUN').delete());
await caso('benefícios: visitante e estranho NÃO leem', NAO, () => como.estranho.doc('beneficiosFechamentos/2026-11').get());
await caso('benefícios: rotina de backup lê', SIM, () => como.backup.collection('beneficiosFechamentos').get());
await caso('benefícios: rotina de backup NÃO grava', NAO, () => como.backup.doc('beneficiosFuncionarios/FUN').update({ vrDiario: 1 }));
await caso('benefícios: Tamara lança falta no registro da Comissão (mesmo documento)', SIM, () => como.tamara.doc('apuracaoRegistros/2026-11-01_2026-11-30_FUN').set({ ocorrencias: FV.arrayUnion({ id: 'x', tipo: 'nao_justificada', data: '2026-11-10', origem: 'beneficios' }) }, { merge: true }));
// ---------- avaliação de desempenho ----------
await env.withSecurityRulesDisabled(async ctx => {
  const db = ctx.firestore();
  const ficha = async (id, dados) => { await db.doc('funcionarios/' + id).set({ ...dados, authEmail: em(id, 1), authUid: uid(id, 1) }); await db.doc('contas/' + uid(id, 1)).set({ funcionarioId: id, email: em(id, 1) }); };
  await ficha('AVF', { nome: 'Ana', perfil: 'funcionario', status: 'ativo', login: 'ana', permissoes: permFunc });
  await ficha('AVG', { nome: 'Gil', perfil: 'funcionario', status: 'ativo', login: 'gil', permissoes: permFunc });
  await ficha('AVA', { nome: 'Adm', perfil: 'administrador', status: 'ativo', login: 'adm', permissoes: permEditar });
  await db.doc('avaliacaoRegistros/R1').set({ funcionarioId: 'AVF', registradoPorId: 'AVA', registradoPorNome: 'Adm', status: 'ativo', descricao: 'Fez bem', historicoAlteracoes: [], origem: 'texto' });
  await db.doc('avaliacaoRegistros/R2').set({ funcionarioId: 'AVG', registradoPorId: 'AVA', registradoPorNome: 'Adm', status: 'ativo', descricao: 'Atrasou', historicoAlteracoes: [], origem: 'voz' });
  await db.doc('avaliacaoRegistros/RW').set({ funcionarioId: 'WAL', registradoPorId: 'WAL', registradoPorNome: 'W', status: 'ativo', descricao: 'x', historicoAlteracoes: [], origem: 'texto' });
  await db.doc('avaliacoesTrimestrais/AVF_2026-T3').set({ funcionarioId: 'AVF', trimestre: '2026-T3', status: 'em_revisao', geradoEm: 'x', historico: [], versoes: [] });
  await db.doc('avaliacoesTrimestrais/AVG_2026-T3').set({ funcionarioId: 'AVG', trimestre: '2026-T3', status: 'aprovada', geradoEm: 'x', historico: [], versoes: [] });
  await db.doc('avaliacoesPublicadas/AVG_2026-T3').set({ funcionarioId: 'AVG', trimestre: '2026-T3', resumo: 'ok' });
  await db.doc('avaliacaoMetas/M1').set({ funcionarioId: 'AVF', descricao: 'Meta visível', status: 'Em andamento', visivelFuncionario: true, historico: [], comentarios: [] });
  await db.doc('avaliacaoMetas/M2').set({ funcionarioId: 'AVF', descricao: 'Meta interna', status: 'Em andamento', visivelFuncionario: false, historico: [], comentarios: [] });
});
const av = { ana: conta('AVF'), gil: conta('AVG'), adm: conta('AVA') };
const novoReg = (fidAlvo, por) => ({ funcionarioId: fidAlvo, registradoPorId: por, registradoPorNome: 'x', status: 'ativo', descricao: 'Organizou a bancada', historicoAlteracoes: [], origem: 'texto', registradoEm: new Date() });
const corr = (extra = {}) => ({ descricao: 'Corrigido', historicoAlteracoes: [{ acao: 'correcao', justificativa: 'erro de digitação' }], ...extra });
await caso('avaliação: administrador cria registro', SIM, () => av.adm.doc('avaliacaoRegistros/N1').set(novoReg('AVF', 'AVA')));
await caso('avaliação: registro NÃO sai em nome de outra pessoa', NAO, () => av.adm.doc('avaliacaoRegistros/N2').set(novoReg('AVF', 'WAL')));
await caso('avaliação: administrador NÃO registra sobre o Master', NAO, () => av.adm.doc('avaliacaoRegistros/N3').set(novoReg('WAL', 'AVA')));
await caso('avaliação: Master registra sobre administrador', SIM, () => como.master.doc('avaliacaoRegistros/N4').set(novoReg('AVA', 'WAL')));
await caso('avaliação: ninguém registra sobre si mesmo', NAO, () => av.adm.doc('avaliacaoRegistros/N6').set(novoReg('AVA', 'AVA')));
await caso('avaliação: funcionário NÃO cria registro', NAO, () => av.ana.doc('avaliacaoRegistros/N5').set(novoReg('AVG', 'AVF')));
await caso('avaliação: funcionário NÃO lê registros (padrão)', NAO, () => av.ana.doc('avaliacaoRegistros/R1').get());
await caso('avaliação: funcionário NÃO lista registros', NAO, () => av.ana.collection('avaliacaoRegistros').get());
await caso('avaliação: administrador lista os registros dos outros (gestão)', SIM, () => av.adm.collection('avaliacaoRegistros').where('funcionarioId', '!=', 'AVA').get());
await caso('gerencial: administrador NÃO lista a coleção incluindo os registros sobre ele', NAO, () => av.adm.collection('avaliacaoRegistros').get());
await caso('gerencial: administrador NÃO lê registros sobre ele mesmo', NAO, () => av.adm.collection('avaliacaoRegistros').where('funcionarioId', '==', 'AVA').get());
await caso('gerencial: Master NÃO lê registros sobre ele mesmo', NAO, () => como.master.collection('avaliacaoRegistros').where('funcionarioId', '==', 'WAL').get());
await caso('gerencial: Master lista os registros dos outros', SIM, () => como.master.collection('avaliacaoRegistros').where('funcionarioId', '!=', 'WAL').get());
await caso('avaliação: correção com histórico', SIM, () => av.adm.doc('avaliacaoRegistros/R1').update(corr()));
await caso('avaliação: correção SEM histórico é recusada', NAO, () => av.adm.doc('avaliacaoRegistros/R1').update({ descricao: 'Sem rastro' }));
await caso('avaliação: correção NÃO apaga o histórico anterior', NAO, () => av.adm.doc('avaliacaoRegistros/R1').update({ descricao: 'x', historicoAlteracoes: [{ acao: 'correcao' }] }));
await caso('avaliação: NÃO troca quem registrou', NAO, () => av.adm.doc('avaliacaoRegistros/R2').update(corr({ registradoPorNome: 'Outro' })));
await caso('avaliação: NÃO troca o funcionário do registro', NAO, () => av.adm.doc('avaliacaoRegistros/R2').update(corr({ funcionarioId: 'AVF' })));
await caso('avaliação: remoção sem justificativa é recusada', NAO, () => av.adm.doc('avaliacaoRegistros/R2').update({ status: 'removido', historicoAlteracoes: [{ acao: 'remocao' }] }));
await caso('avaliação: remoção com justificativa (fica no histórico)', SIM, () => av.adm.doc('avaliacaoRegistros/R2').update({ status: 'removido', justificativaRemocao: 'registrado no funcionário errado', historicoAlteracoes: [{ acao: 'remocao' }] }));
await caso('avaliação: ninguém apaga registro (nem o Master)', NAO, () => como.master.doc('avaliacaoRegistros/R1').delete());
await caso('avaliação: administrador NÃO corrige registro sobre o Master', NAO, () => av.adm.doc('avaliacaoRegistros/RW').update(corr()));
await caso('avaliação: funcionário lê a configuração', SIM, () => av.ana.doc('avaliacaoConfig/geral').get());
await caso('avaliação: funcionário NÃO muda a configuração', NAO, () => av.ana.doc('avaliacaoConfig/geral').set({ registrosVisiveisFuncionario: true }));
await caso('avaliação: administrador libera os registros ao funcionário', SIM, () => av.adm.doc('avaliacaoConfig/geral').set({ registrosVisiveisFuncionario: true }));
await caso('individual: registros diários são internos — funcionário NÃO lê nem os próprios (mesmo com a opção antiga ligada)', NAO, () => av.ana.collection('avaliacaoRegistros').where('funcionarioId', '==', 'AVF').where('status', '==', 'ativo').get());
await caso('avaliação: com a liberação, funcionário NÃO lê registros de outro', NAO, () => av.ana.collection('avaliacaoRegistros').where('funcionarioId', '==', 'AVG').where('status', '==', 'ativo').get());
await caso('avaliação: com a liberação, funcionário NÃO lê registros removidos', NAO, () => av.gil.doc('avaliacaoRegistros/R2').get());
await caso('avaliação: administrador volta a ocultar os registros', SIM, () => av.adm.doc('avaliacaoConfig/geral').set({ registrosVisiveisFuncionario: false }));
await caso('avaliação: oculto de novo, funcionário NÃO lê', NAO, () => av.ana.collection('avaliacaoRegistros').where('funcionarioId', '==', 'AVF').where('status', '==', 'ativo').get());
// avaliação trimestral
const rasc = (f, t) => ({ funcionarioId: f, trimestre: t, status: 'rascunho', geradoEm: 'x', historico: [], versoes: [] });
await caso('avaliação: gera rascunho (id funcionário_trimestre)', SIM, () => av.adm.doc('avaliacoesTrimestrais/AVF_2026-T2').set(rasc('AVF', '2026-T2')));
await caso('avaliação: id fora do padrão é recusado (não duplica)', NAO, () => av.adm.doc('avaliacoesTrimestrais/outra').set(rasc('AVF', '2026-T2')));
await caso('avaliação: NÃO nasce aprovada', NAO, () => av.adm.doc('avaliacoesTrimestrais/AVG_2026-T1').set({ ...rasc('AVG', '2026-T1'), status: 'aprovada' }));
await caso('avaliação: funcionário NÃO lê avaliação em revisão (nem a própria)', NAO, () => av.ana.doc('avaliacoesTrimestrais/AVF_2026-T3').get());
await caso('avaliação: ninguém apaga avaliação', NAO, () => como.master.doc('avaliacoesTrimestrais/AVF_2026-T3').delete());
await caso('avaliação: NÃO publica antes de aprovar', NAO, () => av.adm.doc('avaliacoesPublicadas/AVF_2026-T3').set({ funcionarioId: 'AVF', trimestre: '2026-T3' }));
await caso('avaliação: aprova e publica no mesmo lote', SIM, () => { const b = av.adm.batch(); b.update(av.adm.doc('avaliacoesTrimestrais/AVF_2026-T3'), { status: 'aprovada', historico: [{ texto: 'aprovou' }] }); b.set(av.adm.doc('avaliacoesPublicadas/AVF_2026-T3'), { funcionarioId: 'AVF', trimestre: '2026-T3', resumo: 'ok' }); return b.commit(); });
await caso('avaliação: aprovada NÃO é editada direto', NAO, () => av.adm.doc('avaliacoesTrimestrais/AVF_2026-T3').update({ comentariosAvaliador: 'mudei' }));
await caso('avaliação: reabrir aprovada SEM justificativa é recusado', NAO, () => av.adm.doc('avaliacoesTrimestrais/AVG_2026-T3').update({ status: 'em_revisao', versoes: [{ justificativa: '' }] }));
await caso('avaliação: reabrir aprovada guardando a versão, com justificativa', SIM, () => av.adm.doc('avaliacoesTrimestrais/AVG_2026-T3').update({ status: 'em_revisao', versoes: [{ justificativa: 'nota errada', conteudo: {} }], historico: [{ texto: 'reabriu' }] }));
await caso('avaliação: versões anteriores NÃO são apagadas', NAO, () => av.adm.doc('avaliacoesTrimestrais/AVG_2026-T3').update({ versoes: [] }));
await caso('avaliação: registra feedback na aprovada', SIM, () => av.adm.doc('avaliacoesTrimestrais/AVF_2026-T3').update({ status: 'feedback', feedbackEm: '2026-10-20', feedbackPorNome: 'Adm', historico: [{ texto: 'aprovou' }, { texto: 'feedback' }] }));
await caso('avaliação: funcionário lê a PRÓPRIA avaliação publicada', SIM, () => av.ana.collection('avaliacoesPublicadas').where('funcionarioId', '==', 'AVF').get());
await caso('avaliação: funcionário NÃO lê a avaliação publicada de outro', NAO, () => av.ana.doc('avaliacoesPublicadas/AVG_2026-T3').get());
await caso('avaliação: funcionário NÃO lista todas as publicadas', NAO, () => av.ana.collection('avaliacoesPublicadas').get());
await caso('avaliação: funcionário NÃO altera a própria avaliação publicada', NAO, () => av.ana.doc('avaliacoesPublicadas/AVF_2026-T3').update({ resumo: 'excelente' }));
// metas
await caso('avaliação: funcionário vê as próprias metas visíveis', SIM, () => av.ana.collection('avaliacaoMetas').where('funcionarioId', '==', 'AVF').where('visivelFuncionario', '==', true).get());
await caso('avaliação: funcionário NÃO vê meta interna', NAO, () => av.ana.doc('avaliacaoMetas/M2').get());
await caso('avaliação: funcionário NÃO vê metas de outro', NAO, () => av.gil.doc('avaliacaoMetas/M1').get());
await caso('avaliação: funcionário NÃO muda a própria meta', NAO, () => av.ana.doc('avaliacaoMetas/M1').update({ status: 'Concluída' }));
await caso('avaliação: administrador cria meta', SIM, () => av.adm.doc('avaliacaoMetas/M3').set({ funcionarioId: 'AVG', descricao: 'Conferir antes', status: 'Não iniciada', visivelFuncionario: true, historico: [], comentarios: [] }));
await caso('avaliação: cancelar meta sem justificativa é recusado', NAO, () => av.adm.doc('avaliacaoMetas/M1').update({ status: 'Cancelada', historico: [{ texto: 'x' }] }));
await caso('avaliação: cancelar meta com justificativa', SIM, () => av.adm.doc('avaliacaoMetas/M1').update({ status: 'Cancelada', justificativaCancelamento: 'mudou a função', historico: [{ texto: 'cancelou' }] }));
await caso('avaliação: ninguém apaga meta', NAO, () => av.adm.doc('avaliacaoMetas/M2').delete());
// envio controlado: aprovar trava, o colaborador só vê depois de "Encaminhar"
await caso('avaliação: aprovada e travada NÃO publica junto', NAO, () => { const b = av.adm.batch(); b.update(av.adm.doc('avaliacoesTrimestrais/AVF_2026-T2'), { status: 'aprovada', aguardandoEnvio: true, historico: [{ texto: 'aprovou' }] }); b.set(av.adm.doc('avaliacoesPublicadas/AVF_2026-T2'), { funcionarioId: 'AVF', trimestre: '2026-T2' }); return b.commit(); });
await caso('avaliação: aprova e trava (sem publicar)', SIM, () => av.adm.doc('avaliacoesTrimestrais/AVF_2026-T2').update({ status: 'aprovada', aguardandoEnvio: true, historico: [{ texto: 'aprovou' }] }));
await caso('avaliação: travada NÃO é publicada sozinha', NAO, () => av.adm.doc('avaliacoesPublicadas/AVF_2026-T2').set({ funcionarioId: 'AVF', trimestre: '2026-T2' }));
await caso('avaliação: encaminhar libera e publica no mesmo lote', SIM, () => { const b = av.adm.batch(); b.update(av.adm.doc('avaliacoesTrimestrais/AVF_2026-T2'), { aguardandoEnvio: false, encaminhadaEm: 'x', encaminhadaPorId: 'AVA', encaminhadaPorNome: 'Adm', assinaturaAvaliador: { imagem: 'data:x', nome: 'Adm Teste', porId: 'AVA', em: 'x' }, historico: [{ texto: 'aprovou' }, { texto: 'encaminhou' }] }); b.set(av.adm.doc('avaliacoesPublicadas/AVF_2026-T2'), { funcionarioId: 'AVF', trimestre: '2026-T2' }); return b.commit(); });
await caso('assinatura: enviar SEM a assinatura do avaliador é recusado', NAO, async () => { await como.master.doc('avaliacoesTrimestrais/AVG_2026-T4').set(rasc('AVG', '2026-T4')); await como.master.doc('avaliacoesTrimestrais/AVG_2026-T4').update({ status: 'aprovada', aguardandoEnvio: true, historico: [{ texto: 'aprovou' }] }); return av.adm.doc('avaliacoesTrimestrais/AVG_2026-T4').update({ aguardandoEnvio: false, encaminhadaEm: 'x', encaminhadaPorId: 'AVA', encaminhadaPorNome: 'Adm', historico: [{ texto: 'aprovou' }, { texto: 'enviou' }] }); });
await caso('assinatura: assinar em nome de outra pessoa é recusado', NAO, () => av.adm.doc('avaliacoesTrimestrais/AVG_2026-T4').update({ aguardandoEnvio: false, encaminhadaEm: 'x', encaminhadaPorId: 'AVA', encaminhadaPorNome: 'Adm', assinaturaAvaliador: { imagem: 'data:x', nome: 'Walter', porId: 'WAL', em: 'x' }, historico: [{ texto: 'aprovou' }, { texto: 'enviou' }] }));
await caso('assinatura: funcionário assina a ciência da própria avaliação enviada', SIM, () => av.ana.doc('avaliacoesPublicadas/AVF_2026-T2').update({ assinaturaAvaliado: { imagem: 'data:x', nome: 'Ana Teste', porId: 'AVF', em: 'x' } }));
await caso('assinatura: funcionário NÃO assina de novo (troca a assinatura)', NAO, () => av.ana.doc('avaliacoesPublicadas/AVF_2026-T2').update({ assinaturaAvaliado: { imagem: 'data:y', nome: 'Outra', porId: 'AVF', em: 'y' } }));
await caso('assinatura: funcionário NÃO altera notas/conteúdo ao assinar', NAO, () => av.ana.doc('avaliacoesPublicadas/AVF_2026-T2').update({ media: 5 }));
await caso('assinatura: gestão NÃO apaga a assinatura do avaliado (sem nova versão)', NAO, () => av.adm.doc('avaliacoesPublicadas/AVF_2026-T2').set({ funcionarioId: 'AVF', trimestre: '2026-T2' }));
await caso('assinatura: gestão NÃO forja a assinatura do avaliado', NAO, () => av.adm.doc('avaliacoesPublicadas/AVF_2026-T2').set({ assinaturaAvaliado: { imagem: 'data:z', nome: 'Falsa', porId: 'AVF', em: 'z' } }, { merge: true }));
// nova versão depois de enviada e assinada: reabrir apaga a assinatura do avaliador; aprovar e assinar de novo
await caso('nova versão: reabrir uma avaliação enviada (assinatura do avaliador recomeça)', SIM, async () => { const d = (await av.adm.doc('avaliacoesTrimestrais/AVF_2026-T2').get()).data(); return av.adm.doc('avaliacoesTrimestrais/AVF_2026-T2').update({ status: 'em_revisao', assinaturaAvaliador: FV.delete(), versoes: [...(d.versoes || []), { justificativa: 'ajuste de nota', em: 'x' }], historico: [...(d.historico || []), { texto: 'nova versão' }] }); });
await caso('nova versão: aprovar de novo (travada)', SIM, async () => { const d = (await av.adm.doc('avaliacoesTrimestrais/AVF_2026-T2').get()).data(); return av.adm.doc('avaliacoesTrimestrais/AVF_2026-T2').update({ status: 'aprovada', aguardandoEnvio: true, historico: [...(d.historico || []), { texto: 'aprovou' }] }); });
await caso('nova versão: assinar e enviar substitui a publicação (sem a assinatura antiga do avaliado)', SIM, async () => { const d = (await av.adm.doc('avaliacoesTrimestrais/AVF_2026-T2').get()).data(); const b = av.adm.batch(); b.update(av.adm.doc('avaliacoesTrimestrais/AVF_2026-T2'), { aguardandoEnvio: false, encaminhadaEm: 'y', encaminhadaPorId: 'AVA', encaminhadaPorNome: 'Adm', assinaturaAvaliador: { imagem: 'data:x', nome: 'Adm Teste', porId: 'AVA', em: 'y' }, historico: [...(d.historico || []), { texto: 'assinou e enviou' }] }); b.set(av.adm.doc('avaliacoesPublicadas/AVF_2026-T2'), { funcionarioId: 'AVF', trimestre: '2026-T2', versao: 2, assinaturaAvaliador: { imagem: 'data:x', nome: 'Adm Teste', porId: 'AVA', em: 'y' } }); return b.commit(); });
await caso('avaliação: encaminhada NÃO volta a travar sem reabrir', NAO, () => av.adm.doc('avaliacoesTrimestrais/AVF_2026-T2').update({ aguardandoEnvio: true, historico: [{ texto: 'aprovou' }, { texto: 'encaminhou' }, { texto: 'x' }] }));
await caso('liberação: gera e conclui (travada) outra avaliação', SIM, async () => { await av.adm.doc('avaliacoesTrimestrais/AVF_2026-T1').set(rasc('AVF', '2026-T1')); return av.adm.doc('avaliacoesTrimestrais/AVF_2026-T1').update({ status: 'aprovada', aguardandoEnvio: true, historico: [{ texto: 'concluiu' }] }); });
await caso('liberação: funcionário NÃO lê a própria avaliação concluída e não liberada', NAO, () => av.ana.doc('avaliacoesTrimestrais/AVF_2026-T1').get());
await caso('liberação: funcionário NÃO libera a própria avaliação', NAO, () => { const b = av.ana.batch(); b.update(av.ana.doc('avaliacoesTrimestrais/AVF_2026-T1'), { aguardandoEnvio: false, encaminhadaEm: 'x', encaminhadaPorId: 'AVF', encaminhadaPorNome: 'Ana', historico: [{ texto: 'concluiu' }, { texto: 'liberou' }] }); b.set(av.ana.doc('avaliacoesPublicadas/AVF_2026-T1'), { funcionarioId: 'AVF', trimestre: '2026-T1' }); return b.commit(); });
await caso('liberação: funcionário NÃO cria a própria publicação', NAO, () => av.ana.doc('avaliacoesPublicadas/AVF_2026-T1').set({ funcionarioId: 'AVF', trimestre: '2026-T1' }));
await caso('liberação: liberar uma NÃO libera as outras (só lê a liberada)', SIM, async () => { const q = await av.ana.collection('avaliacoesPublicadas').where('funcionarioId', '==', 'AVF').get(); if (q.docs.some(d => d.id === 'AVF_2026-T1')) throw new Error('T1 apareceu'); return q; });
// responsáveis: quem avalia quem
await caso('avaliação: administrador NÃO altera a lista de responsáveis', NAO, () => av.adm.doc('avaliacaoConfig/responsaveis').set({ mapa: { AVA: ['AVF', 'AVG'] } }));
await caso('avaliação: Master define os responsáveis', SIM, () => como.master.doc('avaliacaoConfig/responsaveis').set({ mapa: { AVA: ['AVF'], AVG: ['AVF'] } }));
await caso('gerencial: funcionário comum, mesmo no fluxo, NÃO acessa a gestão', NAO, () => av.gil.collection('avaliacaoRegistros').where('funcionarioId', 'in', ['AVF']).get());
await caso('gerencial: funcionário comum, mesmo no fluxo, NÃO registra', NAO, () => av.gil.doc('avaliacaoRegistros/RS1').set(novoReg('AVF', 'AVG')));
await caso('avaliação: responsável NÃO lê avaliações fora da lista', NAO, () => av.gil.collection('avaliacoesTrimestrais').where('funcionarioId', 'in', ['AVA']).get());
await caso('avaliação: com responsáveis, administrador NÃO lista todos', NAO, () => av.adm.collection('avaliacaoRegistros').get());
await caso('avaliação: com responsáveis, administrador lê só a lista dele', SIM, () => av.adm.collection('avaliacoesTrimestrais').where('funcionarioId', 'in', ['AVF']).get());
await caso('avaliação: com responsáveis, administrador NÃO registra fora da lista', NAO, () => av.adm.doc('avaliacaoRegistros/RS2').set(novoReg('AVG', 'AVA')));
await caso('avaliação: com responsáveis, quem não está na lista NÃO lê', NAO, () => av.ana.collection('avaliacaoRegistros').where('funcionarioId', 'in', ['AVG']).get());
await caso('avaliação: com responsáveis, o Master continua vendo todos (menos ele mesmo)', SIM, () => como.master.collection('avaliacaoRegistros').where('funcionarioId', '!=', 'WAL').get());
// fluxo com leitura (acompanhar sem avaliar) e administrador que vê tudo
await caso('fluxo: Master grava linhas com permissões derivadas', SIM, () => como.master.doc('avaliacaoConfig/responsaveis').set({ ativo: true, linhas: [], mapa: { AVG: ['AVF'] }, leitura: { AVG: ['AVF'], AVA: ['AVF'] }, verTodos: [] }));
await caso('fluxo: quem só acompanha lê as avaliações liberadas para ele', SIM, () => av.adm.collection('avaliacoesTrimestrais').where('funcionarioId', 'in', ['AVF']).get());
await caso('fluxo: quem só acompanha NÃO registra/avalia', NAO, () => av.adm.doc('avaliacaoRegistros/RS3').set(novoReg('AVF', 'AVA')));
await caso('fluxo: quem só acompanha NÃO libera avaliação', NAO, () => av.adm.doc('avaliacoesPublicadas/AVF_2026-T1').set({ funcionarioId: 'AVF', trimestre: '2026-T1' }));
await caso('fluxo: sem permissão NÃO lê avaliações de outro responsável', NAO, () => av.adm.collection('avaliacoesTrimestrais').where('funcionarioId', 'in', ['AVG']).get());
await caso('fluxo: funcionário comum no fluxo NÃO libera', NAO, () => { const b = av.gil.batch(); b.update(av.gil.doc('avaliacoesTrimestrais/AVF_2026-T1'), { aguardandoEnvio: false, encaminhadaEm: 'x', encaminhadaPorId: 'AVG', encaminhadaPorNome: 'Gil', assinaturaAvaliador: { imagem: 'data:x', nome: 'Gil Teste', porId: 'AVG', em: 'x' }, historico: [{ texto: 'concluiu' }, { texto: 'liberou' }] }); b.set(av.gil.doc('avaliacoesPublicadas/AVF_2026-T1'), { funcionarioId: 'AVF', trimestre: '2026-T1' }); return b.commit(); });
await caso('fluxo: o Master libera (envio explícito)', SIM, () => { const b = como.master.batch(); b.update(como.master.doc('avaliacoesTrimestrais/AVF_2026-T1'), { aguardandoEnvio: false, encaminhadaEm: 'x', encaminhadaPorId: 'WAL', encaminhadaPorNome: 'Walter', assinaturaAvaliador: { imagem: 'data:x', nome: 'Walter Teste', porId: 'WAL', em: 'x' }, historico: [{ texto: 'concluiu' }, { texto: 'liberou' }] }); b.set(como.master.doc('avaliacoesPublicadas/AVF_2026-T1'), { funcionarioId: 'AVF', trimestre: '2026-T1' }); return b.commit(); });
await caso('fluxo: administrador autorizado vê todas', SIM, async () => { await como.master.doc('avaliacaoConfig/responsaveis').set({ ativo: true, linhas: [], mapa: { AVG: ['AVF'] }, leitura: { AVG: ['AVF'] }, verTodos: ['AVA'] }); return av.adm.collection('avaliacaoRegistros').where('funcionarioId', '!=', 'AVA').get(); });
await caso('fluxo: administrador autorizado (só ver) NÃO avalia', NAO, () => av.adm.doc('avaliacaoRegistros/RS4').set(novoReg('AVF', 'AVA')));
await caso('fluxo: colaborador continua sem ver avaliações de outros', NAO, () => av.ana.collection('avaliacoesTrimestrais').where('funcionarioId', 'in', ['AVG']).get());
await caso('avaliação: Master limpa os responsáveis (volta ao padrão)', SIM, () => como.master.doc('avaliacaoConfig/responsaveis').set({ mapa: {} }));
await caso('avaliação: sem responsáveis, administrador lista todos de novo (menos ele)', SIM, () => av.adm.collection('avaliacaoRegistros').where('funcionarioId', '!=', 'AVA').get());
// permissão individual "Minha avaliação" (Equipe)
await caso('minha avaliação: Master desativa para o funcionário', SIM, () => como.master.doc('funcionarios/AVF').update({ 'permissoes.minhaAvaliacao': 'sem_acesso' }));
await caso('minha avaliação: desativada, NÃO lê as próprias avaliações enviadas', NAO, () => av.ana.collection('avaliacoesPublicadas').where('funcionarioId', '==', 'AVF').get());
await caso('minha avaliação: desativada, NÃO lê as próprias metas', NAO, () => av.ana.collection('avaliacaoMetas').where('funcionarioId', '==', 'AVF').where('visivelFuncionario', '==', true).get());
await caso('minha avaliação: desativada, NÃO lê a própria formação', NAO, () => av.ana.collection('cursosProfissionais').where('funcionarioId', '==', 'AVF').get());
await caso('minha avaliação: administrador ativa para funcionário comum', SIM, () => av.adm.doc('funcionarios/AVF').update({ 'permissoes.minhaAvaliacao': 'padrao' }));
await caso('minha avaliação: ativada, lê as próprias avaliações enviadas', SIM, () => av.ana.collection('avaliacoesPublicadas').where('funcionarioId', '==', 'AVF').get());
await caso('minha avaliação: ativada NÃO dá acesso à gestão', NAO, () => av.ana.collection('avaliacoesTrimestrais').where('funcionarioId', '==', 'AVF').get());
await caso('minha avaliação: funcionário NÃO libera a própria permissão', NAO, () => av.gil.doc('funcionarios/AVG').update({ 'permissoes.minhaAvaliacao': 'padrao' }));
// a própria avaliação: nem administrador nem Master pela gestão; só a enviada, pela "Minha avaliação"
await caso('própria: Master gera a avaliação do administrador', SIM, () => como.master.doc('avaliacoesTrimestrais/AVA_2026-T2').set(rasc('AVA', '2026-T2')));
await caso('própria: administrador NÃO lê a própria avaliação pela gestão', NAO, () => av.adm.doc('avaliacoesTrimestrais/AVA_2026-T2').get());
await caso('própria: administrador NÃO edita/aprova a própria avaliação', NAO, () => av.adm.doc('avaliacoesTrimestrais/AVA_2026-T2').update({ status: 'aprovada', aguardandoEnvio: true, historico: [{ texto: 'x' }] }));
await caso('própria: Master conclui (travada) a do administrador', SIM, () => como.master.doc('avaliacoesTrimestrais/AVA_2026-T2').update({ status: 'aprovada', aguardandoEnvio: true, historico: [{ texto: 'concluiu' }] }));
await caso('própria: administrador NÃO publica a própria avaliação', NAO, () => av.adm.doc('avaliacoesPublicadas/AVA_2026-T2').set({ funcionarioId: 'AVA', trimestre: '2026-T2' }));
await caso('própria: antes do envio, administrador NÃO vê na Minha avaliação', SIM, async () => { const q = await av.adm.collection('avaliacoesPublicadas').where('funcionarioId', '==', 'AVA').get(); if (q.size) throw new Error('apareceu antes do envio'); return q; });
await caso('própria: Master envia a do administrador', SIM, () => { const b = como.master.batch(); b.update(como.master.doc('avaliacoesTrimestrais/AVA_2026-T2'), { aguardandoEnvio: false, encaminhadaEm: 'x', encaminhadaPorId: 'WAL', encaminhadaPorNome: 'Walter', assinaturaAvaliador: { imagem: 'data:x', nome: 'Walter Teste', porId: 'WAL', em: 'x' }, historico: [{ texto: 'concluiu' }, { texto: 'enviou' }] }); b.set(como.master.doc('avaliacoesPublicadas/AVA_2026-T2'), { funcionarioId: 'AVA', trimestre: '2026-T2' }); return b.commit(); });
await caso('própria: depois do envio, administrador vê a sua na Minha avaliação', SIM, async () => { const q = await av.adm.collection('avaliacoesPublicadas').where('funcionarioId', '==', 'AVA').get(); if (q.size !== 1) throw new Error('não apareceu'); return q; });
await caso('própria: mesmo enviada, administrador NÃO lê a trimestral pela gestão', NAO, () => av.adm.doc('avaliacoesTrimestrais/AVA_2026-T2').get());
await caso('gerencial: gestão confere se a avaliação do trimestre já existe (documento ainda inexistente)', SIM, () => av.adm.doc('avaliacoesTrimestrais/AVF_2025-T1').get());
await caso('gerencial: funcionário NÃO confere avaliações inexistentes', NAO, () => av.ana.doc('avaliacoesTrimestrais/AVG_2025-T1').get());
await caso('própria: Master NÃO lê a própria avaliação', NAO, () => como.master.collection('avaliacoesTrimestrais').where('funcionarioId', '==', 'WAL').get());
await caso('própria: Master NÃO aprova/publica a própria avaliação', NAO, () => como.master.doc('avaliacoesPublicadas/WAL_2026-T2').set({ funcionarioId: 'WAL', trimestre: '2026-T2' }));
await caso('individual: funcionário NÃO lê avaliação enviada de colega', NAO, () => av.ana.collection('avaliacoesPublicadas').where('funcionarioId', '==', 'AVA').get());
await caso('individual: funcionário NÃO lê avaliação de colega por link direto', NAO, () => av.ana.doc('avaliacoesPublicadas/AVA_2026-T2').get());
// backup e restauração
await caso('avaliação: backup lê os registros', SIM, () => como.backup.collection('avaliacaoRegistros').get());
await caso('avaliação: backup lê as avaliações', SIM, () => como.backup.collection('avaliacoesTrimestrais').get());
await caso('avaliação: backup NÃO grava', NAO, () => como.backup.doc('avaliacaoMetas/M2').update({ status: 'Concluída' }));
await caso('avaliação: administrador NÃO usa a liberação de restauração', NAO, async () => { await como.master.doc('seguranca/restauracao').set({ ate: new Date(Date.now() + 36e5) }); return av.adm.doc('avaliacaoRegistros/R1').delete(); });
await caso('avaliação: Master restaura (com a liberação temporária ligada)', SIM, () => como.master.doc('avaliacaoRegistros/R1').delete());
await caso('avaliação: liberação vencida não vale', NAO, async () => { await como.master.doc('seguranca/restauracao').set({ ate: new Date(Date.now() - 1000) }); return como.master.doc('avaliacaoRegistros/N1').delete(); });
// ---------- desenvolvimento profissional (cursos, certificados, resumo com IA) ----------
await env.withSecurityRulesDisabled(async ctx => {
  const db = ctx.firestore();
  const curso = (fid, extra = {}) => ({ funcionarioId: fid, nome: 'Eletrônica', instituicao: 'Senai', categoria: 'Curso técnico', status: 'ativo', certificado: null, criadoPorId: 'RAI', criadoPorNome: 'Raiany', criadoEm: '2026-11-01', historico: [], ...extra });
  await db.doc('cursosProfissionais/CF').set(curso('AVF'));
  await db.doc('cursosProfissionais/CW').set(curso('WAL', { criadoPorId: 'WAL' }));
  await db.doc('cursosProfissionais/CX').set(curso('AVF', { status: 'excluido', historico: [{ texto: 'excluiu' }] }));
  await db.doc('certificados/K1').set({ funcionarioId: 'AVF', cursoId: 'CF', nome: 'c.pdf', tipo: 'application/pdf', partes: 1, enviadoPorId: 'RAI' });
  await db.doc('certificadosPartes/K1_0').set({ funcionarioId: 'AVF', certificadoId: 'K1', n: 0, dados: 'JVBERi0x' });
  await db.doc('certificados/KW').set({ funcionarioId: 'WAL', cursoId: 'CW', nome: 'w.pdf', tipo: 'application/pdf', partes: 1, enviadoPorId: 'WAL' });
  await db.doc('resumosProfissionais/AVF').set({ funcionarioId: 'AVF', atual: { secoes: { sintese: 'v1' } }, versoes: [] });
  await db.doc('resumosProfissionais/AVA').set({ funcionarioId: 'AVA', versoes: [] });
});
const nc = (fid, por) => ({ funcionarioId: fid, nome: 'Curso novo', categoria: 'Curso livre', status: 'ativo', certificado: null, criadoPorId: por, criadoPorNome: por, criadoEm: '2026-11-06', historico: [] });
await caso('formação: funcionário lê os próprios cursos', SIM, () => av.ana.collection('cursosProfissionais').where('funcionarioId', '==', 'AVF').get());
await caso('formação: funcionário NÃO lê cursos de outro (documento)', NAO, () => av.gil.doc('cursosProfissionais/CF').get());
await caso('formação: funcionário NÃO lista cursos de outro', NAO, () => av.gil.collection('cursosProfissionais').where('funcionarioId', '==', 'AVF').get());
await caso('formação: funcionário NÃO lista todos os cursos', NAO, () => av.ana.collection('cursosProfissionais').get());
await caso('formação: funcionário abre o próprio certificado', SIM, () => av.ana.doc('certificadosPartes/K1_0').get());
await caso('formação: outro funcionário NÃO abre o certificado', NAO, () => av.gil.doc('certificadosPartes/K1_0').get());
await caso('formação: outro funcionário NÃO vê os dados do certificado', NAO, () => av.gil.doc('certificados/K1').get());
await caso('formação: visitante do link NÃO abre certificado', NAO, () => como.visitante.doc('certificadosPartes/K1_0').get());
await caso('formação: estranho NÃO lê cursos', NAO, () => como.estranho.doc('cursosProfissionais/CF').get());
await caso('formação: administrador lê os cursos do funcionário', SIM, () => av.adm.collection('cursosProfissionais').where('funcionarioId', '==', 'AVF').get());
await caso('formação: administrador abre o certificado do funcionário', SIM, () => av.adm.doc('certificadosPartes/K1_0').get());
await caso('formação: administrador NÃO vê os cursos do Master', NAO, () => av.adm.doc('cursosProfissionais/CW').get());
await caso('formação: administrador NÃO abre o certificado do Master', NAO, () => av.adm.doc('certificados/KW').get());
await caso('formação: Master vê os cursos de todos', SIM, () => como.master.collection('cursosProfissionais').where('funcionarioId', '==', 'AVF').get());
await caso('formação: funcionário cadastra o próprio curso', SIM, () => av.ana.doc('cursosProfissionais/N1').set(nc('AVF', 'AVF')));
await caso('formação: funcionário NÃO cadastra curso para outro', NAO, () => av.ana.doc('cursosProfissionais/N2').set(nc('AVG', 'AVF')));
await caso('formação: curso não pode nascer no nome de outra pessoa (criadoPor)', NAO, () => av.ana.doc('cursosProfissionais/N3').set(nc('AVF', 'AVA')));
await caso('formação: administrador cadastra curso para o funcionário', SIM, () => av.adm.doc('cursosProfissionais/N4').set(nc('AVF', 'AVA')));
await caso('formação: administrador NÃO cadastra curso para o Master', NAO, () => av.adm.doc('cursosProfissionais/N5').set(nc('WAL', 'AVA')));
await caso('formação: editar com uma entrada no histórico', SIM, () => av.ana.doc('cursosProfissionais/CF').update({ cargaHoraria: 40, historico: [{ texto: 'editou' }] }));
await caso('formação: editar sem histórico é recusado', NAO, () => av.ana.doc('cursosProfissionais/CF').update({ cargaHoraria: 50 }));
await caso('formação: não troca o dono do curso', NAO, () => av.adm.doc('cursosProfissionais/CF').update({ funcionarioId: 'AVG', historico: [{ texto: 'editou' }, { texto: 'x' }] }));
await caso('formação: outro funcionário NÃO edita', NAO, () => av.gil.doc('cursosProfissionais/CF').update({ nome: 'x', historico: [{ texto: 'editou' }, { texto: 'x' }] }));
await caso('formação: excluir = marcar como excluído, com histórico', SIM, () => av.adm.doc('cursosProfissionais/N4').update({ status: 'excluido', historico: [{ texto: 'excluiu' }] }));
await caso('formação: curso excluído não volta nem muda', NAO, () => av.adm.doc('cursosProfissionais/CX').update({ status: 'ativo', historico: [{ texto: 'excluiu' }, { texto: 'voltou' }] }));
await caso('formação: ninguém apaga curso de verdade', NAO, () => como.master.doc('cursosProfissionais/CF').delete());
await caso('formação: funcionário envia o próprio certificado (registro e partes)', SIM, async () => { const b = av.ana.batch(); b.set(av.ana.doc('certificados/K2'), { funcionarioId: 'AVF', cursoId: 'CF', enviadoPorId: 'AVF', partes: 1 }); b.set(av.ana.doc('certificadosPartes/K2_0'), { funcionarioId: 'AVF', certificadoId: 'K2', n: 0, dados: 'AAAA' }); return b.commit(); });
await caso('formação: NÃO envia certificado no nome de outro', NAO, () => av.ana.doc('certificadosPartes/K3_0').set({ funcionarioId: 'AVG', certificadoId: 'K3', n: 0, dados: 'AAAA' }));
await caso('formação: certificado não é alterado nem apagado', NAO, () => av.adm.doc('certificadosPartes/K1_0').update({ dados: 'BBBB' }));
await caso('formação: certificado não é apagado', NAO, () => como.master.doc('certificados/K1').delete());
await caso('resumo: funcionário lê o próprio resumo', SIM, () => av.ana.doc('resumosProfissionais/AVF').get());
await caso('resumo: outro funcionário NÃO lê', NAO, () => av.gil.doc('resumosProfissionais/AVF').get());
await caso('resumo: funcionário NÃO grava o resumo (só a gestão)', NAO, () => av.ana.doc('resumosProfissionais/AVF').update({ pendente: { secoes: { sintese: 'meu' } } }));
await caso('resumo: administrador grava resumo novo como pendente', SIM, () => av.adm.doc('resumosProfissionais/AVF').set({ funcionarioId: 'AVF', pendente: { secoes: { sintese: 'v2' } } }, { merge: true }));
await caso('resumo: administrador cria o primeiro resumo de quem não tinha', SIM, () => av.adm.doc('resumosProfissionais/AVG').set({ funcionarioId: 'AVG', atual: { secoes: { sintese: 'v1' } } }, { merge: true }));
await caso('resumo: administrador NÃO grava resumo do Master', NAO, () => av.adm.doc('resumosProfissionais/WAL').set({ funcionarioId: 'WAL', atual: { secoes: {} } }, { merge: true }));
await caso('resumo: confirmar guarda a versão anterior', SIM, () => av.adm.doc('resumosProfissionais/AVF').update({ atual: { secoes: { sintese: 'v2' } }, pendente: FV.delete(), versoes: [{ secoes: { sintese: 'v1' } }] }));
await caso('resumo: versões anteriores não são apagadas', NAO, () => av.adm.doc('resumosProfissionais/AVF').update({ versoes: [] }));
await caso('resumo: backup lê (para guardar no backup)', SIM, () => como.backup.doc('resumosProfissionais/AVF').get());
await caso('resumo: backup NÃO grava', NAO, () => como.backup.doc('resumosProfissionais/AVF').update({ pendente: { secoes: {} } }));
await caso('resumo: backup lê os cursos', SIM, () => como.backup.collection('cursosProfissionais').where('funcionarioId', '==', 'AVF').get());
await caso('resumo: backup NÃO grava cursos', NAO, () => como.backup.doc('cursosProfissionais/CF').update({ nome: 'x', historico: [{ texto: 'editou' }, { texto: 'x' }] }));
await caso('resumo: ninguém apaga', NAO, () => como.master.doc('resumosProfissionais/AVF').delete());
// ---------- Central de Monitoramento ----------
await env.withSecurityRulesDisabled(async ctx => { await ctx.firestore().doc('monitoramento/fontes').set({ atualizadoEm: 'x' }); });
const dUso = id => `2026-11-09_${uid(id, 1)}`;
await caso('monitoramento: Master lê', SIM, () => como.master.doc('monitoramento/fontes').get());
await caso('monitoramento: administrador lê', SIM, () => av.adm.doc('monitoramento/fontes').get());
await caso('monitoramento: funcionário NÃO lê', NAO, () => av.ana.doc('monitoramento/fontes').get());
await caso('monitoramento: estranho NÃO lê', NAO, () => como.estranho.doc('monitoramento/fontes').get());
await caso('monitoramento: funcionário NÃO lista a coleção', NAO, () => av.ana.collection('monitoramento').get());
await caso('monitoramento: rotina (backup) grava os resumos', SIM, () => como.backup.doc('monitoramento/banco_2026-11-09').set({ data: '2026-11-09', documentos: 10 }));
await caso('monitoramento: conta parecida com a do backup NÃO grava', NAO, () => como.backupFalso.doc('monitoramento/banco_2026-11-09').set({ data: 'x' }));
await caso('monitoramento: Master grava só a configuração dos alertas', SIM, () => como.master.doc('monitoramento/config').set({ niveis: [70, 85, 95] }));
await caso('monitoramento: funcionário com Central "somente visualizar" lê', SIM, () => como.centralVe.doc('monitoramento/fontes').get());
await caso('monitoramento: funcionário com Central "somente visualizar" lê o uso', SIM, () => como.centralVe.collection('monitoramentoUso').get());
await caso('monitoramento: "somente visualizar" NÃO muda a configuração', NAO, () => como.centralVe.doc('monitoramento/config').set({ niveis: [1, 2, 3] }));
await caso('monitoramento: administrador com Central "sem acesso" NÃO lê', NAO, () => como.admSemCentral.doc('monitoramento/fontes').get());
await caso('monitoramento: administrador com Central "somente visualizar" lê', SIM, () => como.admVeCentral.doc('monitoramento/fontes').get());
await caso('monitoramento: administrador com Central "somente visualizar" NÃO muda a configuração', NAO, () => como.admVeCentral.doc('monitoramento/config').set({ niveis: [1, 2, 3] }));
await caso('monitoramento: administrador sem configuração (padrão) muda a configuração', SIM, () => av.adm.doc('monitoramento/config').set({ niveis: [70, 85, 95] }));
await caso('monitoramento: Master NÃO altera os números das rotinas', NAO, () => como.master.doc('monitoramento/banco_2026-11-09').update({ documentos: 1 }));
await caso('monitoramento: administrador configura os alertas', SIM, () => av.adm.doc('monitoramento/config').set({ niveis: [70, 85, 95] }));
await caso('monitoramento: administrador NÃO altera os números das rotinas', NAO, () => av.adm.doc('monitoramento/banco_2026-11-09').update({ documentos: 1 }));
await caso('uso do app: administrador lê', SIM, () => av.adm.collection('monitoramentoUso').where('dia', '>=', '2026-11-01').get());
await caso('monitoramento: ninguém apaga', NAO, () => como.master.doc('monitoramento/fontes').delete());
await caso('uso do app: cada um grava o próprio documento do dia', SIM, () => av.ana.doc(`monitoramentoUso/${dUso('AVF')}`).set({ dia: '2026-11-09', uid: uid('AVF', 1), leituras: { lotes: 3 } }, { merge: true }));
await caso('uso do app: NÃO grava no documento de outra pessoa', NAO, () => av.ana.doc(`monitoramentoUso/${dUso('AVG')}`).set({ dia: '2026-11-09', uid: uid('AVG', 1) }));
await caso('uso do app: NÃO grava com o uid de outra pessoa dentro', NAO, () => av.ana.doc(`monitoramentoUso/${dUso('AVF')}`).set({ dia: '2026-11-09', uid: uid('AVG', 1) }));
await caso('uso do app: visitante do link NÃO grava', NAO, () => como.visitante.doc('monitoramentoUso/2026-11-09_uid-anon').set({ uid: 'uid-anon' }));
await caso('uso do app: funcionário NÃO lê (nem o próprio)', NAO, () => av.ana.doc(`monitoramentoUso/${dUso('AVF')}`).get());
await caso('uso do app: Master lê', SIM, () => como.master.collection('monitoramentoUso').where('dia', '>=', '2026-11-01').get());
await caso('uso do app: ninguém apaga', NAO, () => como.master.doc(`monitoramentoUso/${dUso('AVF')}`).delete());
console.log(`\n${ok}/${ok + falhas} verificações das regras ${falhas ? 'com FALHAS' : 'OK'}`);
console.log(falhas ? `::error::Regras do banco: ${falhas} verificação(ões) falharam` : `::notice::Regras do banco: ${ok} verificações OK`);
await env.cleanup();
process.exit(falhas ? 1 : 0);
