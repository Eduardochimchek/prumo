// Teste de fumaça ponta a ponta: usa o Prumo como uma pessoa usaria.
// Uso: npm run build && npm run smoke
import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirNavegador } from './browser.mjs';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORTA = 4340;
const BASE = `http://localhost:${PORTA}/`;
const servidor = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', 'preview', '--port', String(PORTA), '--strictPort'], {
  cwd: raiz,
  stdio: 'ignore',
  shell: process.platform === 'win32',
});

const resultados = [];
async function passo(nome, fn) {
  try {
    await fn();
    resultados.push(['ok', nome]);
    console.log('  ✓', nome);
  } catch (e) {
    resultados.push(['falhou', nome, e.message]);
    console.log('  ✗', nome, '→', e.message.split('\n')[0]);
  }
}

try {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(BASE)).ok) break;
    } catch {
      /* subindo */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  const navegador = await abrirNavegador();
  const contexto = await navegador.newContext({ viewport: { width: 1366, height: 900 }, locale: 'pt-BR', acceptDownloads: true });
  const p = await contexto.newPage();
  const erros = [];
  p.on('pageerror', (e) => erros.push(e.message));
  p.on('dialog', (d) => d.accept());

  const entrar = async (login, senha) => {
    await p.goto(BASE);
    await p.waitForSelector('#l-usuario');
    await p.fill('#l-usuario', login);
    await p.fill('#l-senha', senha);
    await p.click('button[type=submit]');
    await p.waitForSelector('.conteudo, .tela-cheia', { timeout: 5000 });
    if (await p.getByRole('button', { name: 'Entendi, vamos lá' }).count()) {
      await p.getByRole('button', { name: 'Entendi, vamos lá' }).click();
      await p.waitForSelector('.conteudo', { timeout: 5000 });
    }
  };
  const sair = async () => {
    await p.click('.cabecalho .barra__usuario');
    await p.getByRole('menuitem', { name: 'Sair' }).click();
    await p.waitForSelector('#l-usuario');
  };
  const aviso = (texto) => p.locator('.aviso', { hasText: texto }).first().waitFor({ timeout: 4000 });

  console.log('Prumo: teste de fumaça');

  await passo('senha errada é recusada', async () => {
    await p.goto(BASE);
    await p.fill('#l-usuario', 'admin');
    await p.fill('#l-senha', 'errada');
    await p.click('button[type=submit]');
    await p.getByText('Usuário ou senha incorretos.').waitFor({ timeout: 3000 });
  });

  await passo('5 tentativas erradas bloqueiam o login', async () => {
    await p.goto(BASE);
    for (let i = 0; i < 5; i++) {
      await p.fill('#l-usuario', 'fulano');
      await p.fill('#l-senha', `errada${i}`);
      await p.click('button[type=submit]');
      await p.waitForTimeout(120);
    }
    await p.getByText(/Acesso bloqueado por 1 min/).waitFor({ timeout: 3000 });
  });

  await passo('aviso de privacidade aparece no primeiro acesso', async () => {
    await p.fill('#l-usuario', 'admin');
    await p.fill('#l-senha', 'admin123');
    await p.click('button[type=submit]');
    await p.getByText('Antes de começar: seus dados').waitFor({ timeout: 4000 });
    await p.getByRole('button', { name: 'Entendi, vamos lá' }).click();
    await p.waitForSelector('.conteudo');
  });

  await passo('página de privacidade abre', async () => {
    await p.goto(BASE + '#/privacidade');
    await p.getByText('Como o Prumo cuida dos seus dados').waitFor({ timeout: 3000 });
  });

  await passo('lançar conta a pagar parcelada em 3x', async () => {
    await p.getByRole('button', { name: 'Lançar' }).click();
    await p.getByRole('menuitem', { name: 'Conta a pagar' }).click();
    await p.fill('#f-desc', 'Teste de fumaça · compressor');
    await p.click('#f-valor');
    await p.keyboard.type('300000'); // R$ 3.000,00
    await p.selectOption('#f-rep', 'parcelado');
    await p.fill('#f-vezes', '3');
    await p.getByRole('button', { name: 'Lançar 3 parcelas' }).click();
    await aviso('3 lançamentos criados');
  });

  await passo('parcelas aparecem na lista com o valor dividido', async () => {
    await p.goto(BASE + '#/contas/pagar?periodo=abertos');
    await p.fill('input[aria-label="Buscar"]', 'fumaça');
    await p.waitForTimeout(200);
    const linhas = await p.locator('.livro__linha').count();
    if (linhas !== 3) throw new Error(`esperava 3 parcelas, achei ${linhas}`);
    const texto = await p.locator('.livro__rodape').innerText();
    if (!texto.includes('3.000,00')) throw new Error(`total errado: ${texto}`);
  });

  await passo('dar baixa e desfazer', async () => {
    await p.locator('.livro__linha').first().click();
    await p.getByRole('button', { name: 'Registrar pagamento' }).click();
    await p.getByRole('button', { name: 'Confirmar pagamento' }).click();
    await aviso('Pagamento registrado');
    await p.locator('.carimbo-grande--pago').waitFor({ timeout: 3000 });
    await p.locator('.aviso button', { hasText: 'Desfazer' }).click();
    await p.getByRole('button', { name: 'Registrar pagamento' }).waitFor({ timeout: 3000 });
    await p.keyboard.press('Escape');
  });

  await passo('pagamento parcial deixa o saldo em aberto', async () => {
    await p.locator('.livro__linha').first().click();
    await p.getByRole('button', { name: 'Registrar pagamento' }).click();
    await p.getByText('Pagamento parcial (o restante continua em aberto)').click();
    await p.getByRole('button', { name: 'Confirmar pagamento' }).click();
    await aviso('ficou em aberto');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(250);
    const linhas = await p.locator('.livro__linha').count();
    if (linhas !== 3) throw new Error(`esperava 3 títulos em aberto (2 parcelas + saldo), achei ${linhas}`);
  });

  await passo('baixa em lote das 3 parcelas', async () => {
    await p.locator('.livro__cabeca input[type=checkbox]').check();
    await p.locator('.barra-lote').getByRole('button', { name: /Pagar/ }).click();
    await p.getByRole('button', { name: 'Confirmar pagamento' }).click();
    await aviso('títulos baixados');
  });

  await passo('importar XML de NF-e de exemplo (gera contas a pagar)', async () => {
    await p.goto(BASE + '#/notas');
    await p.getByRole('button', { name: 'Importar XML' }).click();
    const [download] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Baixar XML de exemplo' }).click()]);
    const pasta = await mkdtemp(path.join(tmpdir(), 'prumo-'));
    const arquivo = path.join(pasta, download.suggestedFilename());
    await download.saveAs(arquivo);
    await p.locator('.bandeja input[type=file]').setInputFiles(arquivo);
    await p.getByText('Entrada · você é o destinatário').waitFor({ timeout: 4000 });
    await p.getByRole('button', { name: 'Importar 1 nota' }).click();
    await aviso('1 nota importada');
    await p.getByText('Contas a pagar desta nota').waitFor({ timeout: 4000 });
    const parcelas = await p.locator('.danfe .titulo-linha').count();
    if (parcelas !== 3) throw new Error(`esperava 3 contas geradas, achei ${parcelas}`);
  });

  await passo('importar a mesma nota de novo é bloqueado', async () => {
    await p.goto(BASE + '#/notas');
    await p.getByRole('button', { name: 'Importar XML' }).click();
    const [download] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Baixar XML de exemplo' }).click()]);
    const pasta = await mkdtemp(path.join(tmpdir(), 'prumo-'));
    const arquivo = path.join(pasta, download.suggestedFilename());
    await download.saveAs(arquivo);
    await p.locator('.bandeja input[type=file]').setInputFiles(arquivo);
    await p.getByText('Já importada').waitFor({ timeout: 4000 });
    await p.keyboard.press('Escape');
  });

  await passo('caixa SEFAZ (simulada): dar ciência e importar', async () => {
    await p.goto(BASE + '#/notas?aba=sefaz');
    await p.getByRole('button', { name: 'Dar ciência e importar' }).first().click();
    await aviso('importada com');
  });

  let saldoAntes = '';
  await passo('orçamento → pedido → nota fiscal (simulada) gera contas a receber', async () => {
    await p.goto(BASE + '#/');
    saldoAntes = (await p.locator('.hoje__saldo-valor').textContent()) ?? '';
    await p.locator('.hoje__vendas').getByText('Vendido no mês').waitFor({ timeout: 3000 });
    const cartaoVendas = p.locator('.numeros__item', { hasText: 'Vendas em' }).locator('.numeros__valor');
    const vendidoAntes = await cartaoVendas.textContent();
    await p.goto(BASE + '#/vendas');
    await p.locator('.pagina-cabeca').getByRole('button', { name: 'Novo orçamento' }).click();
    await p.selectOption('#o-cliente', { label: 'Laje Forte' });
    await p.locator('select[aria-label="Adicionar item"]').selectOption({ index: 1 });
    await p.locator('select[aria-label="Adicionar item"]').selectOption({ index: 2 });
    await p.selectOption('#o-cond', { label: 'Boleto 3x (30/60/90)' });
    await p.getByRole('button', { name: 'Salvar orçamento' }).click();
    await p.getByRole('heading', { name: /Orçamento nº/ }).waitFor({ timeout: 4000 });
    await p.getByRole('button', { name: 'Cliente aprovou' }).click();
    await aviso('Aprovado');
    await p.getByRole('heading', { name: /Pedido nº/ }).waitFor({ timeout: 4000 });
    // pedido aprovado já conta como vendido no mês, antes de faturar
    const pedidoUrl = p.url();
    await p.goto(BASE + '#/');
    const vendidoDepois = await cartaoVendas.textContent();
    if (vendidoDepois === vendidoAntes) throw new Error(`Vendas do mês não mudou ao aprovar o pedido (${vendidoAntes})`);
    await p.goto(pedidoUrl);
    await p.getByRole('heading', { name: /Pedido nº/ }).waitFor({ timeout: 4000 });
    await p.locator('.pagina-cabeca').getByRole('button', { name: 'Emitir nota fiscal' }).click();
    await p.getByRole('button', { name: /Emitir NF-e de/ }).click();
    await aviso('autorizada (simulação)');
    await p.getByText('Contas a receber').first().waitFor({ timeout: 4000 });
    const parcelas = await p.locator('.danfe .titulo-linha').count();
    if (parcelas !== 3) throw new Error(`esperava 3 parcelas a receber, achei ${parcelas}`);
  });

  await passo('gerar boleto/PIX e simular pagamento dá a baixa sozinho', async () => {
    await p.locator('.danfe .titulo-linha__principal').first().click();
    await p.getByRole('button', { name: 'Gerar boleto/PIX' }).click();
    await p.locator('.qrcode').waitFor({ timeout: 3000 });
    await p.locator('.codigo-barras').waitFor({ timeout: 3000 });
    await p.getByRole('button', { name: 'Simular pagamento por PIX' }).click();
    await aviso('recebido por PIX');
    await p.getByText(/Recebido em/).first().waitFor({ timeout: 3000 });
    await p.keyboard.press('Escape');
    await p.keyboard.press('Escape');
    await p.goto(BASE + '#/');
    const saldoDepois = (await p.locator('.hoje__saldo-valor').textContent()) ?? '';
    if (saldoDepois === saldoAntes) throw new Error(`saldo de hoje não mudou (${saldoDepois})`);
  });

  await passo('cadastrar produto novo', async () => {
    await p.goto(BASE + '#/produtos');
    await p.getByRole('button', { name: 'Novo item' }).click();
    await p.fill('#p-nome', 'Brita 1 (m³) fumaça');
    await p.fill('#p-preco', '165,00');
    await p.fill('#p-ncm', '25171000');
    await p.getByRole('button', { name: 'Salvar' }).click();
    await aviso('Produto cadastrado');
    await p.getByText('Brita 1 (m³) fumaça').waitFor({ timeout: 3000 });
  });

  await passo('busca rápida (Ctrl+K) encontra contato', async () => {
    await p.goto(BASE + '#/');
    await p.keyboard.press('Control+k');
    await p.keyboard.type('laje forte');
    await p.locator('.paleta__item', { hasText: 'Laje Forte' }).first().waitFor({ timeout: 3000 });
    await p.keyboard.press('Escape');
  });

  await passo('busca rápida: conta de outra tela abre o detalhe ao chegar', async () => {
    await p.goto(BASE + '#/vendas');
    await p.keyboard.press('Control+k');
    await p.keyboard.type('aluguel');
    await p.locator('.paleta__item', { hasText: 'Aluguel da loja' }).first().click();
    await p.waitForURL(/contas\/pagar/, { timeout: 3000 });
    await p.locator('dialog[open]', { hasText: 'Aluguel da loja' }).waitFor({ timeout: 3000 });
    await p.keyboard.press('Escape');
  });

  await passo('cadastrar usuário de consulta', async () => {
    await p.goto(BASE + '#/usuarios');
    await p.getByRole('button', { name: 'Novo usuário' }).click();
    await p.fill('#u-nome', 'Teste Fumaça');
    await p.fill('#u-email', 'teste.fumaca@exemplo.com');
    await p.locator('.papel', { hasText: 'Consulta' }).click();
    await p.fill('#u-senha', 'Provisoria 2026');
    await p.getByRole('button', { name: 'Cadastrar usuário' }).click();
    await aviso('cadastrado');
    await p.getByText('teste.fumaca', { exact: true }).waitFor({ timeout: 3000 });
  });

  await passo('usuário novo troca a senha provisória no 1º acesso', async () => {
    await sair();
    await p.fill('#l-usuario', 'teste.fumaca');
    await p.fill('#l-senha', 'Provisoria 2026');
    await p.click('button[type=submit]');
    await p.getByText('Crie a sua senha').waitFor({ timeout: 4000 });
    await p.fill('#o-atual', 'Provisoria 2026');
    await p.fill('#o-nova', 'Consulta ok 77');
    await p.fill('#o-conf', 'Consulta ok 77');
    await p.getByRole('button', { name: 'Salvar e entrar' }).click();
    await p.getByRole('button', { name: 'Entendi, vamos lá' }).click();
    await p.waitForSelector('.conteudo');
    await sair();
  });

  await passo('usuário de consulta entra e não pode lançar', async () => {
    await entrar('teste.fumaca', 'Consulta ok 77');
    if (await p.getByRole('button', { name: 'Lançar' }).count()) throw new Error('botão Lançar visível para Consulta');
    await p.goto(BASE + '#/usuarios');
    await p.waitForTimeout(300);
    if (!p.url().endsWith('#/')) throw new Error('Consulta conseguiu abrir Usuários');
    await sair();
  });

  await passo('anonimizar cliente pessoa física (LGPD)', async () => {
    await entrar('admin', 'admin123');
    await p.goto(BASE + '#/contatos');
    await p.locator('.contato-cartao', { hasText: 'João Carlos Ferreira' }).click();
    await p.getByRole('button', { name: 'Anonimizar' }).click();
    await aviso('anonimizados');
    await p.keyboard.press('Escape');
    if (await p.getByText('João Carlos Ferreira').count()) throw new Error('nome ainda aparece');
    await sair();
  });

  await passo('dados persistem após recarregar', async () => {
    await entrar('admin', 'admin123');
    await p.reload();
    await p.waitForSelector('.conteudo');
    await p.goto(BASE + '#/contas/pagar?periodo=quitados');
    await p.fill('input[aria-label="Buscar"]', 'fumaça');
    await p.waitForTimeout(200);
    const n = await p.locator('.livro__linha').count();
    if (n !== 4) throw new Error(`esperava 4 títulos pagos (3 parcelas, uma dividida no pagamento parcial), achei ${n}`);
  });

  await passo('painel de números leva à lista filtrada', async () => {
    await p.goto(BASE + '#/');
    await p.locator('.numeros').getByRole('link', { name: 'Contas vencidas' }).click();
    await p.waitForURL(/contas\/pagar/, { timeout: 3000 });
    const ligado = async () => (await p.locator('.segmentado button[aria-pressed="true"]').innerText()).trim();
    if (!(await ligado()).startsWith('Vencidas')) throw new Error(`filtro errado: ${await ligado()}`);
    await p.locator('.numeros').getByRole('button', { name: 'Próximos 7 dias' }).click();
    if (!(await ligado()).startsWith('7 dias')) throw new Error(`filtro errado: ${await ligado()}`);
  });

  await passo('aprovação: financeiro não paga acima do limite; administrador aprova e libera', async () => {
    await sair();
    await entrar('ana.paula', 'ana123');
    await p.goto(BASE + '#/contas/pagar?periodo=aprovar');
    const primeira = p.locator('.livro__linha').first();
    const descricao = (await primeira.locator('.livro__desc strong').innerText()).trim();
    await primeira.click();
    await p.getByText('Esperando aprovação.').waitFor({ timeout: 3000 });
    if (await p.getByRole('button', { name: 'Registrar pagamento' }).count()) throw new Error('financeiro conseguiria pagar sem aprovação');
    if (await p.getByRole('button', { name: 'Aprovar pagamento' }).count()) throw new Error('financeiro vê o botão de aprovar');
    await p.keyboard.press('Escape');
    await sair();
    await entrar('admin', 'admin123');
    await p.goto(BASE + '#/contas/pagar?periodo=aprovar');
    await p.locator('.livro__linha', { hasText: descricao }).first().click();
    await p.getByRole('button', { name: 'Aprovar pagamento' }).click();
    await aviso('Pagamento aprovado');
    await p.getByRole('button', { name: 'Registrar pagamento' }).waitFor({ timeout: 3000 });
    await p.keyboard.press('Escape');
  });

  await passo('boleto de banco trocado: só paga depois de confirmar a conferência', async () => {
    await p.goto(BASE + '#/contas/pagar?periodo=30d');
    await p.locator('.livro__linha', { hasText: 'pedido 4471' }).click();
    await p.getByText('Banco diferente do habitual').first().waitFor({ timeout: 3000 });
    await p.getByRole('button', { name: 'Registrar pagamento' }).click();
    const confirmar = p.getByRole('button', { name: 'Confirmar pagamento' });
    if (!(await confirmar.isDisabled())) throw new Error('pagamento liberado sem conferir');
    await p.getByText('Conferi com o fornecedor').click();
    await confirmar.click();
    await aviso('Pagamento registrado');
    await p.keyboard.press('Escape');
  });

  await passo('cobrar cliente pelo WhatsApp: mensagem pronta e cobrança registrada', async () => {
    await contexto.route('https://wa.me/**', (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: 'whatsapp' }));
    await p.goto(BASE + '#/');
    const secao = p.locator('section[aria-label="Cobrar hoje"]');
    const cliente = (await secao.locator('.titulo-linha__texto strong').first().innerText()).trim();
    await secao.locator('.titulo-linha__acao button').first().click();
    const msg = await p.locator('#w-msg').inputValue();
    if (!msg.includes('Horizonte Materiais') || !msg.includes('R$')) throw new Error('mensagem sem empresa ou valor');
    const link = p.locator('a', { hasText: 'Abrir no WhatsApp' });
    const href = (await link.getAttribute('href')) ?? '';
    if (!href.startsWith('https://wa.me/?text=')) throw new Error(`na demonstração o link não pode levar número: ${href.slice(0, 30)}`);
    const [aba] = await Promise.all([p.waitForEvent('popup'), link.click()]);
    await aba.close();
    await aviso('Cobrança registrada');
    await p.locator('.atividades', { hasText: `cobrou ${cliente} pelo WhatsApp` }).waitFor({ timeout: 3000 });
  });

  await passo('importar contas de uma planilha colada do Excel', async () => {
    await p.getByRole('button', { name: 'Lançar' }).click();
    await p.getByRole('menuitem', { name: 'Importar planilha' }).click();
    await p.fill(
      '#p-texto',
      ['Vencimento\tDescrição\tFornecedor\tValor\tPago?', '10/12/2026\tSeguro da frota (fumaça)\tSeguradora Fumaça\t1.180,50\t', '05/11/2026\tLimpeza da fachada (fumaça)\tSeguradora Fumaça\t300,00\tsim'].join('\n'),
    );
    await p.getByRole('button', { name: 'Continuar' }).click();
    await p.getByRole('button', { name: 'Importar 2 contas' }).click();
    await aviso('2 contas importadas');
    await p.goto(BASE + '#/contas/pagar?periodo=todos');
    await p.fill('input[aria-label="Buscar"]', '(fumaça)');
    await p.waitForTimeout(200);
    const n = await p.locator('.livro__linha').count();
    if (n !== 2) throw new Error(`esperava 2 contas importadas, achei ${n}`);
  });

  await passo('simulador do fluxo mostra o efeito de uma compra grande', async () => {
    await p.goto(BASE + '#/fluxo');
    await p.getByRole('button', { name: 'Simular um cenário' }).click();
    await p.locator('.simulador .segmentado button', { hasText: 'Entrada ou saída extra' }).click();
    await p.click('#s-valor');
    await p.keyboard.type('2000000'); // R$ 20.000,00
    await p.getByRole('button', { name: 'Adicionar' }).click();
    const dif = await p.locator('.simulacao__resultado .numeros__item', { hasText: 'Diferença no fim' }).locator('.numeros__valor').innerText();
    if (!dif.includes('20.000,00')) throw new Error(`diferença errada: ${dif}`);
  });

  await passo('simulador: adiar pagamento escolhendo primeiro o fornecedor', async () => {
    await p.goto(BASE + '#/contas/pagar');
    await p.goto(BASE + '#/fluxo');
    await p.getByRole('button', { name: 'Simular um cenário' }).click();
    await p.locator('.simulador .segmentado button', { hasText: 'Adiar um pagamento' }).click();
    if (!(await p.locator('#s-conta').isDisabled())) throw new Error('lista de contas liberada antes de escolher o fornecedor');
    // um fornecedor com mais de uma conta: escolhe "Todas"
    const opcoes = await p.locator('#s-quem option').allInnerTexts();
    const comVarias = opcoes.find((o) => /· [2-9]\d* contas ·/.test(o));
    if (!comVarias) throw new Error('nenhum fornecedor com várias contas na demonstração');
    await p.selectOption('#s-quem', { label: comVarias });
    const n = Number(comVarias.match(/· (\d+) contas/)[1]);
    const todas = (await p.locator('#s-conta option').allInnerTexts()).find((o) => o.startsWith(`Todas as ${n} contas`));
    if (!todas) throw new Error('sem a opção de adiar todas as contas do fornecedor');
    await p.selectOption('#s-conta', { label: todas });
    await p.getByRole('button', { name: `Adicionar ${n}` }).click();
    const itens = await p.locator('.simulador__lista li').count();
    if (itens < n) throw new Error(`esperava ${n} mudanças simuladas, achei ${itens}`);
  });

  await passo('retiradas dos sócios aparecem separadas no resultado (DRE)', async () => {
    await p.goto(BASE + '#/relatorios/gerencial');
    await p.locator('.dre__retirada').waitFor({ timeout: 3000 });
    await p.locator('.dre__sobrou', { hasText: 'Sobrou na empresa' }).waitFor({ timeout: 3000 });
  });

  await passo('relatórios: escolhe no Financeiro e no Comercial', async () => {
    await p.goto(BASE + '#/contas/pagar');
    await p.locator('.secoes').getByRole('link', { name: 'Relatórios' }).click();
    await p.waitForURL(/relatorios\?m=financeiro/, { timeout: 3000 });
    if (await p.locator('.indice-rel__item', { hasText: 'Vendas' }).count()) throw new Error('relatório de vendas na lista do Financeiro');
    await p.locator('.indice-rel__item', { hasText: 'Contas a receber' }).click();
    await p.getByRole('heading', { name: 'Contas a receber' }).waitFor({ timeout: 3000 });
    await p.goto(BASE + '#/relatorios?m=comercial');
    await p.locator('.indice-rel__item', { hasText: 'Vendas' }).click();
    await p.getByRole('heading', { name: 'Maiores clientes' }).waitFor({ timeout: 3000 });
  });

  await passo('abas dos módulos: Faturamento abre os pedidos e as notas', async () => {
    await p.goto(BASE + '#/');
    await p.locator('.modulos').getByRole('link', { name: 'Faturamento' }).click();
    await p.waitForURL(/vendas\?aba=pedido/, { timeout: 3000 });
    await p.locator('.secoes').getByRole('link', { name: 'Notas fiscais' }).waitFor({ timeout: 3000 });
    // Contatos é comum: continua dentro do Faturamento
    await p.locator('.secoes').getByRole('link', { name: 'Contatos' }).click();
    await p.waitForURL(/contatos/, { timeout: 3000 });
    if ((await p.locator('.modulos__item.active').innerText()).trim() !== 'Faturamento') throw new Error('saiu do módulo ao abrir Contatos');
  });

  await passo('vendedor entra e só vê o Comercial', async () => {
    await sair();
    await entrar('bruno', 'bruno123');
    if (!p.url().includes('#/vendas')) throw new Error(`vendedor não começou em Vendas: ${p.url()}`);
    if (await p.locator('.modulos').count()) throw new Error('vendedor vê as abas de módulos');
    await p.locator('.secoes__modulo', { hasText: 'Comercial' }).waitFor({ timeout: 3000 });
    await p.getByRole('button', { name: 'Lançar' }).click();
    await p.getByRole('menuitem', { name: 'Orçamento' }).waitFor({ timeout: 3000 });
    if (await p.getByRole('menuitem', { name: 'Conta a pagar' }).count()) throw new Error('vendedor pode lançar conta a pagar');
    await p.keyboard.press('Escape');
    await p.goto(BASE + '#/contas/pagar');
    await p.getByText('Esta tela é de outro módulo').waitFor({ timeout: 3000 });
    await p.goto(BASE + '#/');
    await p.waitForURL(/#\/vendas/, { timeout: 3000 });
    await p.keyboard.press('Control+k');
    await p.keyboard.type('fluxo');
    await p.waitForTimeout(200);
    if (await p.locator('.paleta__item', { hasText: 'Fluxo de caixa' }).count()) throw new Error('busca oferece o fluxo de caixa ao vendedor');
    await p.keyboard.press('Escape');
    await sair();
  });

  if (erros.length) resultados.push(['falhou', 'erros de JavaScript na página', [...new Set(erros)].join(' | ')]);
  await navegador.close();
} finally {
  servidor.kill();
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(servidor.pid), '/T', '/F'], { stdio: 'ignore' });
}

const falhas = resultados.filter((r) => r[0] === 'falhou');
console.log(`\n${resultados.length - falhas.length}/${resultados.length} passos ok`);
for (const f of falhas) console.log('FALHA:', f[1], '·', f[2]);
process.exit(falhas.length ? 1 : 0);
