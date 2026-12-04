// "Hoje": a primeira página do dia. Os números que importam vêm primeiro, grandes
// e com cor (saldo, o que entra e sai hoje, o que venceu, as vendas do mês);
// logo abaixo, o gráfico dos próximos 14 dias. Texto só onde ajuda.

import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { addDias, addMesesChave, dataBR, dataExtenso, diaMes, diffDias, hoje, mesChave, mesLongo, relativoDias, saudacao, tempoRelativo, toISO } from '../lib/dates';
import { moeda, plural } from '../lib/format';
import { useDb } from '../data/store';
import { agenda, briefing, emAberto, fluxoMensal, indices, nomeContato, paraCobrar, porCategoria, saldoConta, statusDe, vendasDoMes } from '../data/selectors';
import { conferirTitulo } from '../data/conferencia';
import type { Lancamento } from '../data/types';
import { useAuth, useUsuario } from '../auth/auth';
import { podeAbrir } from '../auth/modulos';
import { useAcoes } from '../components/Acoes';
import { Agenda } from '../components/charts/Agenda';
import { GraficoFluxoMensal } from '../components/charts/GraficoFluxoMensal';
import { BarrasCategoria } from '../components/charts/BarrasCategoria';
import { Icone } from '../components/Icone';
import { Painel, type ItemPainel } from '../components/Painel';
import { Avatar, Botao, Carimbo, CarimboTexto } from '../components/ui';

function LinhaTitulo({
  l,
  aoAbrir,
  aoBaixar,
  podeBaixar,
  noDia,
}: {
  l: Lancamento;
  aoAbrir: () => void;
  aoBaixar: () => void;
  podeBaixar: boolean;
  noDia?: boolean;
}) {
  const db = useDb();
  const contato = nomeContato(db, l.contatoId);
  const st = statusDe(l);
  const categoria = l.categoriaId ? indices(db).categorias.get(l.categoriaId)?.nome : undefined;
  return (
    <li className="titulo-linha">
      <button type="button" className="titulo-linha__principal" onClick={aoAbrir}>
        <span className={`titulo-linha__sentido titulo-linha__sentido--${l.tipo}`} aria-label={l.tipo === 'pagar' ? 'A pagar' : 'A receber'}>
          <Icone nome={l.tipo} tam={15} />
        </span>
        <span className="titulo-linha__texto">
          <strong className="truncar">{l.descricao}</strong>
          <span className="truncar">
            {noDia
              ? [contato, categoria].filter(Boolean).join(' · ') || l.documento
              : `${contato ? `${contato} · ` : ''}${st === 'vencido' ? `venceu ${relativoDias(l.vencimento)}` : `vence ${relativoDias(l.vencimento)}`}`}
          </span>
        </span>
        <span className="titulo-linha__valor num">{moeda(l.valor)}</span>
      </button>
      <span className="titulo-linha__acao">
        {st === 'vencido' && <Carimbo status="vencido" tipo={l.tipo} />}
        {podeBaixar && (
          <Botao tam="p" variante="secundario" onClick={aoBaixar}>
            {l.tipo === 'pagar' ? 'Pagar' : 'Receber'}
          </Botao>
        )}
      </span>
    </li>
  );
}

function PrimeirosPassos({
  usuarioId,
  podeLancar,
  aoOrcar,
  pedidoId,
}: {
  usuarioId: string;
  podeLancar: boolean;
  aoOrcar: () => void;
  pedidoId?: string;
}) {
  const chave = `prumo:boasvindas2:${usuarioId}`;
  const [visivel, setVisivel] = useState(() => {
    try {
      return localStorage.getItem(chave) !== 'ok';
    } catch {
      return true;
    }
  });
  if (!visivel) return null;
  const fechar = () => {
    try {
      localStorage.setItem(chave, 'ok');
    } catch {
      /* ignora */
    }
    setVisivel(false);
  };
  return (
    <section className="boas-vindas surgir" aria-label="Primeiros passos">
      <div className="boas-vindas__cabeca">
        <div>
          <p className="rotulo">
            Primeiros passos <span className="selo-simulacao">demonstração</span>
          </p>
          <h2>Da venda ao dinheiro no caixa, em quatro passos</h2>
        </div>
        <button type="button" className="btn btn--fantasma btn--p" onClick={fechar}>
          Já vi, esconder
        </button>
      </div>
      <ol className="boas-vindas__lista">
        <li>
          <strong>Faça um orçamento</strong>
          <span>Escolha o cliente e os produtos, a condição de pagamento e salve. Quando ele aprovar, toque em “Cliente aprovou”: vira pedido.</span>
          {podeLancar && (
            <button type="button" className="link" onClick={aoOrcar}>
              Novo orçamento
            </button>
          )}
        </li>
        <li>
          <strong>Emita a nota</strong>
          <span>No pedido aprovado, “Emitir nota fiscal”. A nota sai autorizada e as contas a receber são lançadas sozinhas, já parceladas.</span>
          {pedidoId && (
            <Link className="link" to={`/vendas/${pedidoId}`}>
              Ver pedido aprovado
            </Link>
          )}
        </li>
        <li>
          <strong>Gere o boleto</strong>
          <span>Abra uma parcela da venda e toque em “Gerar boleto/PIX”: sai o boleto com código de barras e o QR code do PIX.</span>
        </li>
        <li>
          <strong>Simule o pagamento</strong>
          <span>Toque em “Simular pagamento”. A baixa é feita sozinha e o saldo de hoje e o fluxo de caixa se atualizam.</span>
        </li>
      </ol>
    </section>
  );
}

export function Hoje() {
  const db = useDb();
  const usuario = useUsuario();
  const { pode } = useAuth();
  // o painel é do Financeiro; vendas e notas só aparecem para quem também tem esses módulos
  const veVendas = podeAbrir(usuario, '/vendas');
  const veNotas = podeAbrir(usuario, '/notas');
  const acoes = useAcoes();
  const navegar = useNavigate();
  const ref = hoje();
  const [diaSel, setDiaSel] = useState(ref);

  const b = useMemo(() => briefing(db, ref), [db, ref]);
  const vm = useMemo(() => vendasDoMes(db, ref), [db, ref]);
  const dias = useMemo(() => agenda(db, ref, 14), [db, ref]);
  const meses = useMemo(() => fluxoMensal(db, 5, 2, ref), [db, ref]);
  const categorias = useMemo(() => porCategoria(db, 'pagar', mesChave(ref)), [db, ref]);
  const idx = indices(db);
  const contas = db.contas.filter((c) => c.ativa).map((c) => ({ c, saldo: saldoConta(db, c, ref) }));
  const maxConta = Math.max(1, ...contas.map((x) => Math.abs(x.saldo)));
  const primeiroNome = usuario.nome.split(' ')[0];
  const dia = dias.find((d) => d.data === diaSel) ?? dias[0];

  // boletos a pagar nos próximos 30 dias com alerta grave (banco trocado, já pago, valor diferente da nota)
  const conferir = useMemo(() => {
    const ate = addDias(ref, 30);
    return db.lancamentos
      .filter((l) => l.tipo === 'pagar' && emAberto(l) && l.vencimento <= ate)
      .map((l) => ({ l, alerta: conferirTitulo(db, l, ref).find((a) => a.nivel === 'critico') }))
      .filter((x): x is { l: Lancamento; alerta: NonNullable<typeof x.alerta> } => !!x.alerta)
      .sort((a, b) => (a.l.vencimento < b.l.vencimento ? -1 : 1));
  }, [db, ref]);
  const cobrar = useMemo(() => paraCobrar(db, ref, 3), [db, ref]);

  // ----- painel de números -----
  const { pagar, receber } = b;
  const mesNome = mesLongo(mesChave(ref)).split(' de ')[0];
  const menor = b.projecao.menor;
  const sobe = b.saldoFimMes >= b.saldo;
  // Contas a receber / a pagar: o total em aberto e, embaixo, vencido, vencendo hoje e o que vem depois
  const contasDe = (tipo: 'receber' | 'pagar'): ItemPainel => {
    const r = tipo === 'receber' ? receber : pagar;
    const depois = r.aberto.total - r.vencido.total - r.hoje.total;
    return {
      chave: `contas-${tipo}`,
      rotulo: tipo === 'receber' ? 'Contas a receber' : 'Contas a pagar',
      valor: moeda(r.aberto.total),
      tom: tipo === 'receber' ? 'entrada' : 'saida',
      zerado: !r.aberto.qtd,
      largo: true,
      para: `/contas/${tipo}`,
      partes: [
        { rotulo: 'Vencido', valor: moeda(r.vencido.total), tom: r.vencido.qtd ? 'critico' : undefined },
        { rotulo: 'Vencendo hoje', valor: moeda(r.hoje.total), tom: r.hoje.qtd ? 'atencao' : undefined },
        { rotulo: tipo === 'receber' ? 'A receber' : 'A pagar', valor: moeda(depois) },
      ],
    };
  };
  const painel: ItemPainel[] = [
    {
      chave: 'saldo',
      rotulo: 'Saldo em caixa',
      valor: moeda(b.saldo),
      valorClasse: 'hoje__saldo-valor',
      tom: 'marca',
      destaque: true,
      para: '/fluxo',
      nota: (
        <>
          <span>
            Fim de {mesNome}: <strong>{moeda(b.saldoFimMes)}</strong>
          </span>
          <Icone nome={sobe ? 'sobe' : 'desce'} tam={15} className={sobe ? 'entrada-txt' : 'saida-txt'} />
          {menor.saldo < 0 && <span className="critico-txt">fica negativo em {diaMes(menor.data)}</span>}
        </>
      ),
    },
    contasDe('receber'),
    contasDe('pagar'),
    {
      chave: 'vendas',
      rotulo: `Vendas em ${mesNome}`,
      valor: moeda(vm.vendido.total),
      tom: 'entrada',
      zerado: !vm.vendido.total,
      largo: true,
      para: veVendas ? '/vendas' : undefined,
      // o que o comercial vendeu no mês (pedido aprovado), faturado ou não; embaixo, a fila
      partes: [
        { rotulo: `Pedido pendente (${vm.orcamentos.qtd})`, valor: moeda(vm.orcamentos.total) },
        { rotulo: `Pedido aprovado (${vm.pedidos.qtd})`, valor: moeda(vm.pedidos.total), tom: vm.pedidos.qtd ? 'atencao' : undefined },
        { rotulo: `Pedido faturado (${vm.notas.length})`, valor: moeda(vm.faturado), tom: vm.faturado ? 'entrada' : undefined },
      ],
    },
    {
      chave: 'entra',
      rotulo: 'Entra hoje',
      valor: moeda(receber.hoje.total),
      tom: 'entrada',
      zerado: !receber.hoje.qtd,
      para: `/contas/receber?de=${ref}&ate=${ref}`,
      nota: receber.hoje.qtd ? plural(receber.hoje.qtd, 'recebimento', 'recebimentos') : 'nada previsto',
    },
    {
      chave: 'sai',
      rotulo: 'Sai hoje',
      valor: moeda(pagar.hoje.total),
      tom: 'saida',
      zerado: !pagar.hoje.qtd,
      para: `/contas/pagar?de=${ref}&ate=${ref}`,
      nota: pagar.hoje.qtd ? plural(pagar.hoje.qtd, 'conta', 'contas') : 'nada vence',
    },
    {
      chave: 'vencidas',
      rotulo: 'Contas vencidas',
      valor: moeda(pagar.vencido.total),
      tom: 'critico',
      zerado: !pagar.vencido.qtd,
      para: '/contas/pagar?periodo=vencidos',
      nota: pagar.vencido.qtd ? plural(pagar.vencido.qtd, 'conta a pagar', 'contas a pagar') : 'tudo em dia',
    },
    {
      chave: 'atrasados',
      rotulo: 'Recebimentos atrasados',
      valor: moeda(receber.vencido.total),
      tom: 'critico',
      zerado: !receber.vencido.qtd,
      para: '/contas/receber?periodo=vencidos',
      nota: receber.vencido.qtd ? plural(receber.vencido.qtd, 'recebimento', 'recebimentos') : 'ninguém atrasado',
    },
  ];

  // ----- pendências -----
  const pendencias: ReactNode[] = [];
  if (b.aprovar.length) {
    const total = b.aprovar.reduce((a, l) => a + l.valor, 0);
    const souAprovador = pode('aprovar');
    pendencias.push(
      <li key="aprovar" className="titulo-linha">
        <button type="button" className="titulo-linha__principal" onClick={() => navegar('/contas/pagar?periodo=aprovar')}>
          <span className="titulo-linha__sentido titulo-linha__sentido--atencao">
            <Icone nome="cadeado" tam={15} />
          </span>
          <span className="titulo-linha__texto">
            <strong className="truncar">
              {b.aprovar.length === 1 ? '1 pagamento espera' : `${b.aprovar.length} pagamentos esperam`} {souAprovador ? 'a sua aprovação' : 'aprovação do administrador'}
            </strong>
            <span className="truncar">
              {b.aprovar.slice(0, 2).map((l) => l.descricao).join(' · ')}
              {b.aprovar.length > 2 ? ` e mais ${b.aprovar.length - 2}` : ''}
            </span>
          </span>
          <span className="titulo-linha__valor num">{moeda(total)}</span>
        </button>
        <span className="titulo-linha__acao">
          <Botao tam="p" onClick={() => navegar('/contas/pagar?periodo=aprovar')}>
            {souAprovador ? 'Aprovar' : 'Ver'}
          </Botao>
        </span>
      </li>,
    );
  }
  conferir.slice(0, 3).forEach(({ l, alerta }) =>
    pendencias.push(
      <li key={`conf-${l.id}`} className="titulo-linha">
        <button type="button" className="titulo-linha__principal" onClick={() => acoes.verLancamento(l.id)}>
          <span className="titulo-linha__sentido titulo-linha__sentido--critico">
            <Icone nome="alerta" tam={15} />
          </span>
          <span className="titulo-linha__texto">
            <strong className="truncar">Conferir antes de pagar: {alerta.titulo.toLowerCase()}</strong>
            <span className="truncar">
              {l.descricao} · vence {relativoDias(l.vencimento)}
            </span>
          </span>
          <span className="titulo-linha__valor num">{moeda(l.valor)}</span>
        </button>
        <span className="titulo-linha__acao">
          <Botao tam="p" onClick={() => acoes.verLancamento(l.id)}>
            Conferir
          </Botao>
        </span>
      </li>,
    ),
  );
  b.vencidos.filter((l) => l.tipo === 'pagar').slice(0, 5).forEach((l) =>
    pendencias.push(
      <LinhaTitulo key={l.id} l={l} podeBaixar={pode('baixar')} aoAbrir={() => acoes.verLancamento(l.id)} aoBaixar={() => acoes.darBaixa([l.id])} />,
    ),
  );
  (veNotas ? b.notasSemTitulo.slice(0, 2) : []).forEach((n) =>
    pendencias.push(
      <li key={n.id} className="titulo-linha">
        <button type="button" className="titulo-linha__principal" onClick={() => navegar(`/notas/${n.id}`)}>
          <span className="titulo-linha__sentido">
            <Icone nome="nota" tam={15} />
          </span>
          <span className="titulo-linha__texto">
            <strong className="truncar">NF {n.numero} ainda não virou conta a pagar</strong>
            <span className="truncar">
              {n.emitente.fantasia || n.emitente.nome} · {plural(n.duplicatas.length || 1, 'parcela', 'parcelas')}
            </span>
          </span>
          <span className="titulo-linha__valor num">{moeda(n.totais.nota)}</span>
        </button>
        <span className="titulo-linha__acao">
          <Botao tam="p" onClick={() => navegar(`/notas/${n.id}`)}>
            Gerar contas
          </Botao>
        </span>
      </li>,
    ),
  );
  if (veNotas && b.sefazPendentes.length) {
    pendencias.push(
      <li key="sefaz" className="titulo-linha">
        <button type="button" className="titulo-linha__principal" onClick={() => navegar('/notas?aba=sefaz')}>
          <span className="titulo-linha__sentido">
            <Icone nome="escudo" tam={15} />
          </span>
          <span className="titulo-linha__texto">
            <strong className="truncar">
              {b.sefazPendentes.length === 1 ? '1 nota emitida contra o seu CNPJ aguarda' : `${b.sefazPendentes.length} notas emitidas contra o seu CNPJ aguardam`} manifestação
            </strong>
            <span className="truncar">Caixa de entrada da SEFAZ · {b.sefazPendentes.map((s) => s.emitenteNome.split(' ')[0]).join(', ')}</span>
          </span>
          <span className="titulo-linha__valor num">{moeda(b.sefazPendentes.reduce((a, s) => a + s.valor, 0))}</span>
        </button>
        <span className="titulo-linha__acao">
          <Botao tam="p" onClick={() => navegar('/notas?aba=sefaz')}>
            Abrir
          </Botao>
        </span>
      </li>,
    );
  }

  return (
    <div className="hoje">
      {db.demo && (
        <PrimeirosPassos
          usuarioId={usuario.id}
          podeLancar={pode('vender')}
          aoOrcar={() => acoes.novoOrcamento()}
          pedidoId={veVendas ? vm.pedidos.lista[0]?.id : undefined}
        />
      )}
      <section className="hoje__abertura surgir" aria-label="Resumo do dia">
        <header className="pagina-cabeca hoje__cabeca">
          <div className="pagina-cabeca__texto">
            <p className="rotulo">{dataExtenso(ref)}</p>
            <h1>
              {saudacao()}, {primeiroNome}.
            </h1>
          </div>
          <div className="pagina-cabeca__acoes">
            <Botao variante="primario" icone="pagar" onClick={() => navegar('/contas/pagar?periodo=7d')}>
              Ver o que vence na semana
            </Botao>
            {pode('importar') && (
              <Botao icone="enviar" onClick={() => acoes.importarNotas()}>
                Importar XML de nota
              </Botao>
            )}
          </div>
        </header>
        <Painel rotulo="Números do dia" itens={painel} />
      </section>

      <section className="surgir-3 hoje__agenda">
        <div className="secao-titulo">
          <h2>Próximos 14 dias</h2>
          <div className="acoes legenda">
            <span>
              <i style={{ background: 'var(--entrada)' }} /> A receber
            </span>
            <span>
              <i style={{ background: 'var(--saida)' }} /> A pagar
            </span>
          </div>
        </div>
        <Agenda dias={dias} selecionado={diaSel} aoSelecionar={setDiaSel} />
        <div className="dia-detalhe">
          <div className="dia-detalhe__cabeca">
            <h3>
              {dia.data === ref ? 'Hoje' : relativoDias(dia.data) === 'amanhã' ? 'Amanhã' : dataExtenso(dia.data, false)}
              <span className="muted"> · {plural(dia.itens.length, 'vencimento', 'vencimentos')}</span>
            </h3>
            <div className="dia-detalhe__totais num">
              {dia.receber > 0 && <span className="entrada-txt">+ {moeda(dia.receber)}</span>}
              {dia.pagar > 0 && <span className="saida-txt">− {moeda(dia.pagar)}</span>}
            </div>
          </div>
          {dia.itens.length === 0 ? (
            <p className="muted" style={{ padding: '14px 0' }}>
              Nada vence neste dia.
            </p>
          ) : (
            <ul className="lista-titulos">
              {dia.itens.slice(0, 8).map((l) => (
                <LinhaTitulo key={l.id} l={l} noDia podeBaixar={pode('baixar')} aoAbrir={() => acoes.verLancamento(l.id)} aoBaixar={() => acoes.darBaixa([l.id])} />
              ))}
              {dia.itens.length > 8 && (
                <li className="muted" style={{ padding: '10px 0' }}>
                  e mais {dia.itens.length - 8}:{' '}
                  <Link to={`/contas/pagar?de=${dia.data}&ate=${dia.data}`}>ver todos</Link>
                </li>
              )}
            </ul>
          )}
        </div>
      </section>

      {veVendas && (
      <section className="hoje__vendas surgir-4" aria-label="Vendas do mês">
        <div className="secao-titulo">
          <h2>Vendas de {mesLongo(vm.mes).split(' de ')[0]}</h2>
          <Link to="/vendas" className="link" style={{ fontSize: 14 }}>
            Abrir vendas →
          </Link>
        </div>
        <div className="hoje__vendas-corpo">
          <dl className="placar">
            <div className={`placar__destaque${vm.vendido.total ? '' : ' placar__destaque--zerado'}`}>
              <dt>Vendido no mês</dt>
              <dd>{moeda(vm.vendido.total)}</dd>
              <span className="placar__nota">
                {plural(vm.vendido.qtd, 'venda', 'vendas')}, faturadas ou não
                {vm.vendidoAnterior > 0
                  ? ` · ${mesLongo(addMesesChave(vm.mes, -1)).split(' de ')[0].replace(/^./, (c) => c.toUpperCase())} fechou em ${moeda(vm.vendidoAnterior)}`
                  : ''}
              </span>
            </div>
            <div className="placar__clicavel">
              <dt>
                <Link to="/vendas?aba=orcamento">Pedido pendente</Link>
              </dt>
              <dd className="num">{vm.orcamentos.qtd}</dd>
              <span className="placar__nota num">{moeda(vm.orcamentos.total)} · orçamento</span>
            </div>
            <div className={`placar__clicavel${vm.pedidos.qtd ? ' placar--atencao' : ''}`}>
              <dt>
                <Link to="/vendas?aba=pedido">Pedido aprovado</Link>
              </dt>
              <dd className="num">{vm.pedidos.qtd}</dd>
              <span className="placar__nota num">{moeda(vm.pedidos.total)} · a faturar</span>
            </div>
            <div>
              <dt>Pedido faturado</dt>
              <dd className="num">{vm.notas.length}</dd>
              <span className="placar__nota num">{moeda(vm.faturado)} · nota no mês</span>
            </div>
          </dl>
          <div>
            <p className="rotulo" style={{ marginBottom: 6 }}>
              Últimas notas emitidas
            </p>
            {vm.notas.length ? (
              <ul className="lista-titulos">
                {vm.notas.slice(0, 4).map((n) => (
                  <li key={n.id} className="titulo-linha">
                    <button type="button" className="titulo-linha__principal" onClick={() => veNotas && navegar(`/notas/${n.id}`)}>
                      <span className="titulo-linha__sentido titulo-linha__sentido--receber">
                        <Icone nome="nota" tam={15} />
                      </span>
                      <span className="titulo-linha__texto">
                        <strong className="truncar">{n.destinatario.fantasia || n.destinatario.nome}</strong>
                        <span className="truncar">
                          NF {n.numero} · {dataBR(n.emissao.slice(0, 10))}
                          {n.duplicatas.length > 1 ? ` · ${n.duplicatas.length} parcelas` : ''}
                        </span>
                      </span>
                      <span className="titulo-linha__valor num">{moeda(n.totais.nota)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Nenhuma nota de venda neste mês ainda.</p>
            )}
          </div>
        </div>
      </section>
      )}

      <div className="hoje__colunas surgir-4">
        <section>
          <div className="secao-titulo">
            <h2>Para resolver</h2>
            {pendencias.length > 0 && <CarimboTexto variante="vencido">{pendencias.length} pendências</CarimboTexto>}
          </div>
          {pendencias.length ? (
            <ul className="lista-titulos">{pendencias}</ul>
          ) : (
            <div className="aviso-caixa aviso-caixa--ok">
              <Icone nome="check" />
              <span>Tudo em dia: nenhuma conta vencida, nenhuma nota esperando.</span>
            </div>
          )}
        </section>
        <section aria-label="Cobrar hoje">
          <div className="secao-titulo">
            <h2>Cobrar hoje</h2>
            {cobrar.length > 0 && (
              <span className="muted num" style={{ fontSize: 13 }}>
                {moeda(cobrar.reduce((a, l) => a + l.valor, 0))}
              </span>
            )}
          </div>
          {cobrar.length ? (
            <ul className="lista-titulos">
              {cobrar.slice(0, 6).map((l) => {
                const atraso = l.vencimento < ref ? diffDias(ref, l.vencimento) : 0;
                const ultima = l.cobrancasEnviadas?.at(-1);
                const cobradoHoje = !!ultima && toISO(new Date(ultima.em)) === ref;
                return (
                  <li key={l.id} className="titulo-linha">
                    <button type="button" className="titulo-linha__principal" onClick={() => acoes.verLancamento(l.id)}>
                      <span className={`titulo-linha__sentido titulo-linha__sentido--${atraso ? 'critico' : 'receber'}`}>
                        <Icone nome="receber" tam={15} />
                      </span>
                      <span className="titulo-linha__texto">
                        <strong className="truncar">{nomeContato(db, l.contatoId) || l.descricao}</strong>
                        <span className="truncar">
                          {atraso ? `${plural(atraso, 'dia', 'dias')} de atraso` : l.vencimento === ref ? 'vence hoje' : `vence ${relativoDias(l.vencimento)}`}
                          {ultima ? ` · cobrado ${tempoRelativo(ultima.em)}` : ''}
                        </span>
                      </span>
                      <span className="titulo-linha__valor num">{moeda(l.valor)}</span>
                    </button>
                    {pode('baixar') && (
                      <span className="titulo-linha__acao titulo-linha__acao--sempre">
                        <Botao
                          tam="p"
                          icone="conversa"
                          variante={cobradoHoje ? 'fantasma' : 'secundario'}
                          aria-label={`Cobrar ${nomeContato(db, l.contatoId)} no WhatsApp`}
                          onClick={() => acoes.cobrarWhatsApp(l.id)}
                        >
                          <span className="so-tela-larga">{cobradoHoje ? 'Cobrado' : 'WhatsApp'}</span>
                        </Botao>
                      </span>
                    )}
                  </li>
                );
              })}
              {cobrar.length > 6 && (
                <li className="muted" style={{ padding: '10px 0' }}>
                  e mais {cobrar.length - 6}: <Link to="/contas/receber?periodo=7d">ver todos</Link>
                </li>
              )}
            </ul>
          ) : (
            <div className="aviso-caixa aviso-caixa--ok">
              <Icone nome="check" />
              <span>Ninguém para cobrar agora: nenhum cliente atrasado e nada vencendo nos próximos 3 dias.</span>
            </div>
          )}
        </section>
      </div>

      <div className="hoje__graficos">
        <section>
          <div className="secao-titulo">
            <h2>Fluxo de caixa</h2>
            <div className="acoes">
              <div className="legenda">
                <span>
                  <i style={{ background: 'var(--entrada)' }} /> Entradas
                </span>
                <span>
                  <i style={{ background: 'var(--saida)' }} /> Saídas
                </span>
                <span>
                  <i style={{ background: 'var(--entrada-suave)' }} />
                  <i style={{ background: 'var(--saida-suave)', marginLeft: -4 }} /> Previsto
                </span>
                <span>
                  <i className="linha" style={{ background: 'var(--tinta)' }} /> Saldo no fim do mês
                </span>
              </div>
            </div>
          </div>
          <GraficoFluxoMensal meses={meses} />
          <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>
            Passe o mouse (ou toque) num mês para ver os valores. <Link to="/fluxo">Tabela completa no Fluxo de caixa →</Link>
          </p>
        </section>
        <section>
          <div className="secao-titulo">
            <h2>Para onde vai o dinheiro</h2>
            <span className="muted" style={{ fontSize: 13 }}>
              {mesLongo(mesChave(ref))}
            </span>
          </div>
          <BarrasCategoria linhas={categorias} tipo="pagar" limite={6} />
          <Link to="/relatorios/gerencial" className="hoje__saldo-link" style={{ marginTop: 14 }}>
            Ver DRE gerencial <Icone nome="avancar" tam={15} />
          </Link>
        </section>
      </div>
      <div className="hoje__colunas">
        <section aria-label="Saldo por conta">
          <div className="secao-titulo">
            <h2>Saldo por conta</h2>
            <span className="num" style={{ fontWeight: 600 }}>
              {moeda(b.saldo)}
            </span>
          </div>
          <ul className="contas-saldo contas-saldo--solto">
            {contas.map(({ c, saldo }) => (
              <li key={c.id}>
                <div className="contas-saldo__linha">
                  <span>
                    <Icone nome={c.tipo === 'caixa' ? 'dinheiro' : 'banco'} tam={15} /> {c.nome}
                  </span>
                  <span className={`num${saldo < 0 ? ' critico-txt' : ''}`}>{moeda(saldo)}</span>
                </div>
                <div className="barra-fina" aria-hidden="true">
                  <span style={{ width: `${(Math.abs(saldo) / maxConta) * 100}%`, background: saldo < 0 ? 'var(--critico)' : undefined }} />
                </div>
              </li>
            ))}
          </ul>
          <Link to="/fluxo" className="hoje__saldo-link">
            Ver projeção dia a dia <Icone nome="avancar" tam={15} />
          </Link>
        </section>
        <section className="hoje__atividade">
          <div className="secao-titulo">
            <h2>Atividade</h2>
            <span className="muted" style={{ fontSize: 13 }}>
              quem fez o quê
            </span>
          </div>
          <ol className="atividades">
            {db.atividades.filter((a) => a.tipo !== 'seguranca' && a.tipo !== 'privacidade').slice(0, 7).map((a) => {
              const u = idx.usuarios.get(a.usuarioId);
              return (
                <li key={a.id}>
                  <Avatar nome={u?.nome ?? '?'} tam="p" />
                  <span className="atividades__texto">{a.texto}</span>
                  <time className="atividades__quando" dateTime={a.em}>
                    {tempoRelativo(a.em)}
                  </time>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </div>
  );
}
