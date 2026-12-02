// "E se…?": simula mudanças no fluxo de caixa sem gravar nada. Adiar um pagamento, um cliente
// atrasar (ou não pagar), uma entrada/saída extra, recebimentos menores (ex.: split payment).

import { useState } from 'react';
import { addDias, dataBR, diaMes, type ISODate } from '../lib/dates';
import { moeda, plural } from '../lib/format';
import { emAberto, indices, type Cenario } from '../data/selectors';
import type { Database, Lancamento } from '../data/types';
import { Icone } from './Icone';
import { Botao, Campo, Entrada, EntradaMoeda, Segmentado, Selecao } from './ui';

export type Ajuste =
  | { id: string; tipo: 'mover'; lancamentoId: string; data: ISODate | null; texto: string }
  | { id: string; tipo: 'extra'; data: ISODate; valor: number; texto: string }
  | { id: string; tipo: 'reducao'; pct: number; texto: string };

export function cenarioDe(ajustes: Ajuste[]): Cenario {
  const c: Cenario = { mover: {}, extras: [], reducaoRecebimentosPct: 0 };
  for (const a of ajustes) {
    if (a.tipo === 'mover') c.mover![a.lancamentoId] = a.data;
    else if (a.tipo === 'extra') c.extras!.push({ id: a.id, data: a.data, valor: a.valor, descricao: a.texto });
    else c.reducaoRecebimentosPct = a.pct;
  }
  return c;
}

type Modo = 'adiar' | 'atrasar' | 'extra' | 'reducao';

const SEM_CONTATO = '-';
const TODAS = 'todas';

export interface GrupoContato {
  chave: string;
  nome: string;
  contas: Lancamento[];
  total: number;
}

/** Contas agrupadas por fornecedor/cliente (em ordem alfabética), para escolher primeiro quem e depois qual conta. */
export function agruparPorContato(db: Database, contas: Lancamento[], semContato: string): GrupoContato[] {
  const idx = indices(db);
  const grupos = new Map<string, GrupoContato>();
  for (const l of contas) {
    const chave = l.contatoId ?? SEM_CONTATO;
    const c = l.contatoId ? idx.contatos.get(l.contatoId) : undefined;
    const g = grupos.get(chave) ?? { chave, nome: c ? c.fantasia || c.nome : semContato, contas: [], total: 0 };
    g.contas.push(l);
    g.total += l.valor;
    grupos.set(chave, g);
  }
  return [...grupos.values()].sort((a, b) => (a.chave === SEM_CONTATO ? 1 : b.chave === SEM_CONTATO ? -1 : a.nome.localeCompare(b.nome, 'pt-BR')));
}
let seq = 0;
const novoId = () => `aj${++seq}`;

export function Simulador({ db, ref, horizonte, ajustes, aoMudar }: { db: Database; ref: ISODate; horizonte: number; ajustes: Ajuste[]; aoMudar: (a: Ajuste[]) => void }) {
  const [modo, setModo] = useState<Modo>('adiar');
  // primeiro escolhe o fornecedor (ou cliente), depois a conta dele (ou todas)
  const [quem, setQuem] = useState('');
  const [contaId, setContaId] = useState('');
  const [novaData, setNovaData] = useState('');
  const [atraso, setAtraso] = useState('30');
  const [sentido, setSentido] = useState<'saida' | 'entrada'>('saida');
  const [valor, setValor] = useState(0);
  const [dataExtra, setDataExtra] = useState(addDias(ref, 7));
  const [descricao, setDescricao] = useState('');
  const [pct, setPct] = useState('10');

  const ate = addDias(ref, horizonte - 1);
  const movidos = new Set(ajustes.flatMap((a) => (a.tipo === 'mover' ? [a.lancamentoId] : [])));
  const opcoes = (tipo: 'pagar' | 'receber') =>
    db.lancamentos
      .filter((l) => l.tipo === tipo && emAberto(l) && l.vencimento <= ate && !movidos.has(l.id))
      .sort((a, b) => (a.vencimento < b.vencimento ? -1 : a.vencimento > b.vencimento ? 1 : b.valor - a.valor));
  const tipoDoModo = modo === 'atrasar' ? 'receber' : 'pagar';
  const grupos = agruparPorContato(db, opcoes(tipoDoModo), tipoDoModo === 'pagar' ? 'Contas sem fornecedor' : 'Contas sem cliente');
  const grupo = grupos.find((g) => g.chave === quem);
  // fornecedor com uma conta só: já vem escolhida
  const escolhidas = !grupo ? [] : contaId === TODAS ? grupo.contas : grupo.contas.filter((l) => l.id === (grupo.contas.length === 1 ? grupo.contas[0].id : contaId));
  const rotulo = (l: Lancamento) => `${dataBR(l.vencimento).slice(0, 5)} · ${l.descricao} · ${moeda(l.valor)}`;
  const temReducao = ajustes.some((a) => a.tipo === 'reducao');
  const trocarModo = (m: Modo) => {
    setModo(m);
    setQuem('');
    setContaId('');
  };
  const limparEscolha = () => {
    setQuem('');
    setContaId('');
  };
  const depoisDe = (l: Lancamento, dias: number) => addDias(l.vencimento < ref ? ref : l.vencimento, dias);

  const adicionar = () => {
    if (modo === 'adiar' && escolhidas.length) {
      aoMudar([
        ...ajustes,
        ...escolhidas.map((l): Ajuste => {
          const data = novaData || depoisDe(l, 15);
          return { id: novoId(), tipo: 'mover', lancamentoId: l.id, data, texto: `Pagar “${l.descricao}” (${moeda(l.valor)}) em ${diaMes(data)}` };
        }),
      ]);
      limparEscolha();
      setNovaData('');
    } else if (modo === 'atrasar' && escolhidas.length) {
      aoMudar([
        ...ajustes,
        ...escolhidas.map((l): Ajuste => {
          const data = atraso === 'nunca' ? null : depoisDe(l, Number(atraso));
          return {
            id: novoId(),
            tipo: 'mover',
            lancamentoId: l.id,
            data,
            texto: data ? `“${l.descricao}” (${moeda(l.valor)}) atrasa ${atraso} dias, entra em ${diaMes(data)}` : `“${l.descricao}” (${moeda(l.valor)}) não é pago`,
          };
        }),
      ]);
      limparEscolha();
    } else if (modo === 'extra' && valor > 0 && dataExtra) {
      const nome = descricao.trim() || (sentido === 'saida' ? 'Saída extra' : 'Entrada extra');
      aoMudar([...ajustes, { id: novoId(), tipo: 'extra', data: dataExtra, valor: sentido === 'saida' ? -valor : valor, texto: `${nome}: ${sentido === 'saida' ? 'sai' : 'entra'} ${moeda(valor)} em ${diaMes(dataExtra)}` }]);
      setValor(0);
      setDescricao('');
    } else if (modo === 'reducao') {
      const n = Math.min(50, Math.max(1, Math.round(Number(pct) || 0)));
      aoMudar([...ajustes.filter((a) => a.tipo !== 'reducao'), { id: novoId(), tipo: 'reducao', pct: n, texto: `Recebimentos chegam ${n}% menores` }]);
    }
  };

  const pronto =
    ((modo === 'adiar' || modo === 'atrasar') && escolhidas.length > 0) || (modo === 'extra' && valor > 0 && !!dataExtra) || (modo === 'reducao' && Number(pct) >= 1 && Number(pct) <= 50);

  return (
    <div className="simulador">
      <Segmentado
        rotulo="O que simular"
        valor={modo}
        aoMudar={trocarModo}
        opcoes={[
          { valor: 'adiar', rotulo: 'Adiar um pagamento' },
          { valor: 'atrasar', rotulo: 'Cliente atrasar' },
          { valor: 'extra', rotulo: 'Entrada ou saída extra' },
          { valor: 'reducao', rotulo: 'Receber menos' },
        ]}
      />
      <div className="grade-form simulador__form">
        {(modo === 'adiar' || modo === 'atrasar') && (
          <>
            <Campo className="c3" rotulo={modo === 'adiar' ? 'Fornecedor' : 'Cliente'} htmlFor="s-quem">
              <Selecao
                id="s-quem"
                value={quem}
                onChange={(e) => {
                  setQuem(e.target.value);
                  setContaId('');
                }}
              >
                <option value="">{grupos.length ? `Escolha o ${modo === 'adiar' ? 'fornecedor' : 'cliente'}` : 'Nada em aberto no período'}</option>
                {grupos.map((g) => (
                  <option key={g.chave} value={g.chave}>
                    {g.nome} · {plural(g.contas.length, 'conta', 'contas')} · {moeda(g.total)}
                  </option>
                ))}
              </Selecao>
            </Campo>
            <Campo className="c3" rotulo="Conta" htmlFor="s-conta">
              <Selecao id="s-conta" value={grupo?.contas.length === 1 ? grupo.contas[0].id : contaId} disabled={!grupo || grupo.contas.length === 1} onChange={(e) => setContaId(e.target.value)}>
                {!grupo && <option value="">Escolha antes o {modo === 'adiar' ? 'fornecedor' : 'cliente'}</option>}
                {grupo && grupo.contas.length > 1 && <option value="">Qual conta?</option>}
                {grupo && grupo.contas.length > 1 && <option value={TODAS}>Todas as {grupo.contas.length} contas · {moeda(grupo.total)}</option>}
                {grupo?.contas.map((l) => (
                  <option key={l.id} value={l.id}>
                    {rotulo(l)}
                  </option>
                ))}
              </Selecao>
            </Campo>
            {modo === 'adiar' ? (
              <Campo className="c2" rotulo="Pagar em" htmlFor="s-data" dica={escolhidas.length && !novaData ? '15 dias depois do vencimento, se não escolher.' : undefined}>
                <Entrada id="s-data" type="date" min={ref} value={novaData} onChange={(e) => setNovaData(e.target.value)} />
              </Campo>
            ) : (
              <Campo className="c2" rotulo="Atraso" htmlFor="s-atraso">
                <Selecao id="s-atraso" value={atraso} onChange={(e) => setAtraso(e.target.value)}>
                  <option value="15">15 dias</option>
                  <option value="30">30 dias</option>
                  <option value="60">60 dias</option>
                  <option value="nunca">Não vai pagar</option>
                </Selecao>
              </Campo>
            )}
          </>
        )}
        {modo === 'extra' && (
          <>
            <Campo className="c2 m3" rotulo="Tipo" htmlFor="s-sentido">
              <Selecao id="s-sentido" value={sentido} onChange={(e) => setSentido(e.target.value as 'saida' | 'entrada')}>
                <option value="saida">Saída (compra, reforma…)</option>
                <option value="entrada">Entrada (empréstimo, venda…)</option>
              </Selecao>
            </Campo>
            <Campo className="c2 m3" rotulo="Valor" htmlFor="s-valor">
              <EntradaMoeda id="s-valor" valor={valor} aoMudar={setValor} />
            </Campo>
            <Campo className="c2 m3" rotulo="Data" htmlFor="s-dextra">
              <Entrada id="s-dextra" type="date" min={ref} value={dataExtra} onChange={(e) => setDataExtra(e.target.value)} />
            </Campo>
            <Campo className="c4" rotulo="Descrição (opcional)" htmlFor="s-desc">
              <Entrada id="s-desc" value={descricao} placeholder="Ex.: compra de estoque para o verão" onChange={(e) => setDescricao(e.target.value)} />
            </Campo>
          </>
        )}
        {modo === 'reducao' && (
          <Campo
            className="c3"
            rotulo="Quanto a menos em cada recebimento (%)"
            htmlFor="s-pct"
            dica="Útil para testar o split payment da reforma tributária (a partir de 2027 o imposto pode ser retido quando o cliente paga). Aqui não descontamos a guia de imposto que deixaria de ser paga: é um teste de aperto."
          >
            <Entrada id="s-pct" type="number" min={1} max={50} value={pct} onChange={(e) => setPct(e.target.value)} />
          </Campo>
        )}
        <div className="c2 simulador__botao">
          <Botao icone="mais" variante="primario" disabled={!pronto} onClick={adicionar}>
            {modo === 'reducao' && temReducao ? 'Trocar' : escolhidas.length > 1 ? `Adicionar ${escolhidas.length}` : 'Adicionar'}
          </Botao>
        </div>
      </div>

      {ajustes.length > 0 && (
        <ul className="simulador__lista" aria-label="Mudanças simuladas">
          {ajustes.map((a) => (
            <li key={a.id}>
              <Icone nome={a.tipo === 'extra' ? (a.valor < 0 ? 'pagar' : 'receber') : a.tipo === 'reducao' ? 'desce' : 'calendario'} tam={16} />
              <span>{a.texto}</span>
              <Botao tam="p" variante="fantasma" icone="fechar" aria-label={`Tirar: ${a.texto}`} onClick={() => aoMudar(ajustes.filter((x) => x.id !== a.id))} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
