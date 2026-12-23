import { useState } from 'react';
import type { ReactNode } from 'react';
import { Empty, announce } from './ui.tsx';
import { Icon } from './icons.tsx';

export interface Column<T> {
  label: string;
  /** Plain value used for searching, filtering, sorting and CSV. */
  value: (row: T) => string | number;
  render?: (row: T) => ReactNode;
  /** 'select' offers the distinct values; 'date' offers a from-to range on YYYY-MM-DD values. */
  filter?: 'select' | 'date';
}
const PAGE = 12;

export function DataTable<T extends { id: number }>({ caption, rows, columns, initial = {}, exportName, empty = 'No records found.', card, board }: {
  caption: string; rows: T[]; columns: Column<T>[]; initial?: Record<string, string>; exportName?: string; empty?: string;
  /** Offers a card view of the same filtered rows. */
  card?: (row: T) => ReactNode;
  /** Offers a board view with one lane for each group. */
  board?: { lanes: string[]; lane: (row: T) => string; canMove: (row: T, lane: string) => boolean; move: (row: T, lane: string) => void };
}) {
  const [dragged, setDragged] = useState<T>();
  const [view, setView] = useState<'board' | 'cards' | 'table'>(board ? 'board' : card ? 'cards' : 'table');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<Record<string, string>>(initial);
  const [sort, setSort] = useState<{ label: string; down: boolean }>();
  const [page, setPage] = useState(0);
  const set = (key: string, value: string) => { setFilters((f) => ({ ...f, [key]: value })); setPage(0); };
  const active = !!search || Object.values(filters).some(Boolean);

  const matched = rows.filter((row) =>
    columns.map((c) => c.value(row)).join(' ').toLowerCase().includes(search.toLowerCase()) &&
    columns.every((c) => {
      const value = String(c.value(row));
      if (c.filter === 'select') return !filters[c.label] || value === filters[c.label];
      if (c.filter === 'date') {
        const day = value.slice(0, 10), from = filters[`${c.label}:from`], to = filters[`${c.label}:to`];
        return (!from || day >= from) && (!to || (!!day && day <= to));
      }
      return true;
    }));
  const sorter = sort && columns.find((c) => c.label === sort.label);
  if (sorter) matched.sort((a, b) => {
    const x = sorter.value(a), y = sorter.value(b);
    const order = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true });
    return sort!.down ? -order : order;
  });
  const pages = Math.max(1, Math.ceil(matched.length / PAGE));
  const current = Math.min(page, pages - 1);

  function download() {
    const cell = (v: unknown) => `"${String(v).replace(/^[=+\-@\t\r](?!$)/, "'$&").replaceAll('"', '""')}"`;
    const csv = [columns.map((c) => cell(c.label)), ...matched.map((r) => columns.map((c) => cell(c.value(r))))].map((l) => l.join(',')).join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
    link.download = `${exportName}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
    announce(`Exported ${matched.length} rows to ${exportName}.csv`);
  }

  return (
    <section className="browser" aria-label={caption}>
      <div className="filters card" role="search">
        <label><span>Search</span><input type="search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} /></label>
        {columns.filter((c) => c.filter).map((c) => c.filter === 'select' ? (
          <label key={c.label}><span>{c.label}</span>
            <select value={filters[c.label] ?? ''} onChange={(e) => set(c.label, e.target.value)}>
              <option value="">All</option>
              {[...new Set([...rows.map((r) => String(c.value(r))), ...(filters[c.label] ? [filters[c.label]] : [])])]
                .filter(Boolean).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((v) => <option key={v}>{v}</option>)}
            </select>
          </label>
        ) : (['from', 'to'] as const).map((end) => (
          <label key={c.label + end}><span>{c.label} {end}</span>
            <input type="date" value={filters[`${c.label}:${end}`] ?? ''} onChange={(e) => set(`${c.label}:${end}`, e.target.value)} />
          </label>
        )))}
      </div>
      <div className="table-tools">
        <p role="status" className="muted">{matched.length} of {rows.length} shown</p>
        {card && (
          <div className="views" role="group" aria-label="View">
            {([...(board ? [['board', 'Board']] : []), ['cards', 'Cards'], ['table', 'Table']] as ['board' | 'cards' | 'table', string][]).map(([v, label]) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>
                <Icon name={v === 'board' ? 'board' : v === 'cards' ? 'grid' : 'list'} size={16} />{label}
              </button>
            ))}
          </div>
        )}
        {active && <button type="button" onClick={() => { setSearch(''); setFilters({}); setPage(0); }}>Clear filters</button>}
        {exportName && <button type="button" onClick={download} disabled={!matched.length}>Export CSV</button>}
      </div>
      {view === 'board' && board && card ? (
        <div className="board">
          {board.lanes.map((lane) => {
            const items = matched.filter((r) => board.lane(r) === lane);
            return (
              <div key={lane} className={`lane ${dragged && board.canMove(dragged, lane) ? 'target' : ''}`}
                onDragOver={(e) => { if (dragged && board.canMove(dragged, lane)) e.preventDefault(); }}
                onDrop={(e) => { e.preventDefault(); if (dragged) board.move(dragged, lane); setDragged(undefined); }}>
                <h2>{lane} <span>{items.length}</span></h2>
                {items.map((row) => {
                  const movable = board.lanes.some((l) => board.canMove(row, l) && l !== lane);
                  return (
                    <div key={row.id} className={`${movable ? 'movable' : ''} ${dragged?.id === row.id ? 'dragging' : ''}`} draggable={movable}
                      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(row.id)); setDragged(row); }}
                      onDragEnd={() => setDragged(undefined)}>{card(row)}</div>
                  );
                })}
              </div>
            );
          })}
        </div>
      ) : view === 'cards' && card && matched.length ? (
        <div className="card-grid">{matched.slice(current * PAGE, (current + 1) * PAGE).map((row) => <div key={row.id}>{card(row)}</div>)}</div>
      ) : matched.length ? (
        <div className="table-wrap card" tabIndex={0} role="region" aria-label={`${caption} table`}>
          <table>
            <caption className="sr-only">{caption}. Column headings are buttons that sort the table.</caption>
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c.label} scope="col" aria-sort={sort?.label === c.label ? (sort.down ? 'descending' : 'ascending') : undefined}>
                    <button type="button" className="sort" onClick={() => setSort({ label: c.label, down: sort?.label === c.label && !sort.down })}>
                      {c.label} <span aria-hidden="true">{sort?.label === c.label ? (sort.down ? '▼' : '▲') : '↕'}</span>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matched.slice(current * PAGE, (current + 1) * PAGE).map((row) => (
                <tr key={row.id}>{columns.map((c) => <td key={c.label}>{c.render ? c.render(row) : c.value(row)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty>{empty}</Empty>}
      {pages > 1 && view !== 'board' && (
        <nav className="pager" aria-label={`${caption} pages`}>
          <button type="button" disabled={!current} onClick={() => setPage(current - 1)}>Previous</button>
          <span>Page {current + 1} of {pages}</span>
          <button type="button" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Next</button>
        </nav>
      )}
    </section>
  );
}
