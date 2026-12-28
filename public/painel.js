const $ = (id) => document.getElementById(id);
const data = (s) => new Date(s * 1000).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const SITUACAO = { respondida: 'respondida', parcial: 'respondida em parte', sem_informacao: 'não soube responder', particular: 'assunto particular', fora_do_tema: 'fora do tema', erro: 'a IA falhou' };

async function api(caminho = '', metodo = 'GET', corpo) {
  const r = await fetch(`/api/painel${caminho}`, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: corpo && JSON.stringify(corpo) });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && caminho !== '/entrar') mostrarEntrada();
  if (!r.ok) throw new Error(typeof d.detail === 'string' ? d.detail : 'Não deu certo. Tente de novo.');
  return d;
}

function mostrarEntrada() { $('entrar').hidden = false; $('dentro').hidden = true; }

function criar(nome, classe, texto) {
  const e = document.createElement(nome);
  if (classe) e.className = classe;
  if (texto) e.textContent = texto;
  return e;
}

function acao(texto, fazer) {
  const b = criar('button', 'simples', texto);
  b.type = 'button';
  b.addEventListener('click', async () => {
    b.disabled = true;
    try { await fazer(); await carregar(); } catch (erro) { b.disabled = false; alert(erro.message); }
  });
  return b;
}

function preencher(id, itens, vazio, montar) {
  $(id).replaceChildren(...(itens.length ? itens.map(montar) : [criar('p', 'vazio', vazio)]));
}

function lacuna(l) {
  const e = criar('div', 'item pendente');
  e.append(criar('h3', '', l.falta));
  if (l.pergunta && l.pergunta !== l.falta) e.append(criar('p', 'nota', `Pergunta: ${l.pergunta}`));
  e.append(criar('p', 'nota', l.vezes ? `Pedido ${l.vezes} vez${l.vezes > 1 ? 'es' : ''}, a última em ${data(l.vista)}. Motivo: ${l.motivo}.` : 'Dúvida que surgiu ao montar o site.'));
  const f = criar('form');
  const campo = criar('textarea');
  campo.rows = 2; campo.maxLength = 2000; campo.required = true;
  campo.setAttribute('aria-label', `Resposta para: ${l.falta}`);
  campo.placeholder = 'Ex.: Bruno usou Kubernetes por 1 ano na empresa X.';
  const acoes = criar('div', 'acoes');
  acoes.append(criar('button', '', 'Salvar resposta'), acao('Ignorar', () => api(`/lacunas/${l.id}`, 'DELETE')));
  f.append(campo, acoes);
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try { await api('/fatos', 'POST', { titulo: l.falta, texto: campo.value, lacuna: l.id }); await carregar(); } catch (erro) { alert(erro.message); }
  });
  e.append(f);
  return e;
}

function fato(f) {
  const e = criar('div', 'item adicionado');
  e.append(criar('h3', '', f.titulo), criar('p', '', f.texto), acao('Apagar', () => api(`/fatos/${f.id}`, 'DELETE')));
  return e;
}

function mensagem(m) {
  const e = criar('div', 'item');
  const a = criar('a', '', m.email);
  a.href = `mailto:${m.email}`;
  const nota = criar('p', 'nota', `${data(m.momento)}, `);
  nota.append(a);
  e.append(criar('h3', '', m.nome), nota, criar('p', '', m.texto), acao('Apagar', () => api(`/mensagens/${m.id}`, 'DELETE')));
  return e;
}

function conversa(c) {
  const e = criar('div', 'item');
  const nota = `${data(c.momento)}, ${SITUACAO[c.situacao] || c.situacao}${c.motivo ? ` (${c.motivo})` : ''}`;
  e.append(criar('h3', '', c.pergunta), criar('p', '', c.resposta), criar('p', 'nota', nota));
  return e;
}

async function carregar() {
  const d = await api();
  $('entrar').hidden = true;
  $('dentro').hidden = false;
  preencher('lacunas', d.lacunas, 'Nada pendente.', lacuna);
  preencher('fatos', d.fatos, 'Você ainda não adicionou nada por aqui.', fato);
  preencher('mensagens', d.mensagens, 'Nenhuma mensagem.', mensagem);
  preencher('conversas', d.conversas, 'Nenhuma conversa ainda.', conversa);
}

$('entrar').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('erro').textContent = '';
  try { await api('/entrar', 'POST', { senha: $('senha').value }); $('senha').value = ''; await carregar(); } catch (erro) { $('erro').textContent = erro.message; }
});
$('novo').addEventListener('submit', async (e) => {
  e.preventDefault();
  try { await api('/fatos', 'POST', { titulo: $('titulo').value, texto: $('fato').value }); e.target.reset(); await carregar(); } catch (erro) { alert(erro.message); }
});
carregar().catch(() => mostrarEntrada());
