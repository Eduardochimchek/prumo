// Painel de números: o que se lê primeiro numa tela. Cada número tem rótulo
// escrito, um filete com a cor do que ele significa e, quando faz sentido,
// leva à lista filtrada. Número zerado perde a cor (cor só quando significa algo).

import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router';
import { classes } from './ui';

export type TomPainel = 'entrada' | 'saida' | 'critico' | 'atencao' | 'marca' | 'neutro';

/** Uma linha embaixo do número grande (ex.: "Vencido R$ 1.200,00"). */
export interface PartePainel {
  rotulo: string;
  valor: ReactNode;
  /** cor do valor; só quando significa algo (ex.: vencido em vermelho) */
  tom?: TomPainel;
}

export interface ItemPainel {
  chave: string;
  rotulo: string;
  valor: ReactNode;
  nota?: ReactNode;
  /** os totais que compõem o número, um por linha */
  partes?: PartePainel[];
  tom?: TomPainel;
  zerado?: boolean;
  /** ocupa a linha inteira no celular, com o número maior (ex.: saldo em caixa) */
  destaque?: boolean;
  /** ocupa a linha inteira no celular (ex.: número com partes embaixo) */
  largo?: boolean;
  para?: string;
  aoClicar?: () => void;
  /** filtro ligado (só com aoClicar) */
  ativo?: boolean;
  valorClasse?: string;
}

/**
 * No celular os números ficam de dois em dois. O que sobra sozinho numa linha
 * (antes de um número largo ou no fim) ocupa a largura toda.
 */
function sozinhos(itens: ItemPainel[]): Set<string> {
  const res = new Set<string>();
  let fila: string[] = [];
  const fechar = () => {
    if (fila.length % 2 === 1) res.add(fila[fila.length - 1]);
    fila = [];
  };
  for (const i of itens) {
    if (i.destaque || i.largo) fechar();
    else fila.push(i.chave);
  }
  fechar();
  return res;
}

export function Painel({ itens, rotulo, className }: { itens: ItemPainel[]; rotulo: string; className?: string }) {
  const sobra = sozinhos(itens);
  return (
    <dl className={classes('numeros', `numeros--${itens.length}`, className)} aria-label={rotulo} style={{ '--numeros-n': itens.length } as CSSProperties}>
      {itens.map((i) => (
        <div
          key={i.chave}
          className={classes(
            'numeros__item',
            `numeros__item--${i.zerado ? 'zerado' : (i.tom ?? 'neutro')}`,
            (i.para || i.aoClicar) && 'numeros__item--clicavel',
            i.ativo && 'numeros__item--ativo',
            i.destaque && 'numeros__item--destaque',
            i.largo && 'numeros__item--largo',
            sobra.has(i.chave) && 'numeros__item--sozinho',
          )}
        >
          <dt>
            {i.para ? (
              <Link to={i.para}>{i.rotulo}</Link>
            ) : i.aoClicar ? (
              <button type="button" onClick={i.aoClicar} aria-pressed={i.ativo ?? false}>
                {i.rotulo}
              </button>
            ) : (
              i.rotulo
            )}
          </dt>
          <dd className={classes('numeros__valor', i.valorClasse)}>{i.valor}</dd>
          {i.nota != null && <dd className="numeros__nota">{i.nota}</dd>}
          {i.partes && i.partes.length > 0 && (
            <dd className="numeros__partes-dd">
              <ul className="numeros__partes">
                {i.partes.map((p) => (
                  <li key={p.rotulo}>
                    <span>{p.rotulo}</span>
                    <span className={classes('num', p.tom && `numeros__parte--${p.tom}`)}>{p.valor}</span>
                  </li>
                ))}
              </ul>
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}
