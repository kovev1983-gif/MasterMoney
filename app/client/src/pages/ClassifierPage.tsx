import symbolNames from '../shared/i18n/symbols.json';
import { tr, language } from '../shared/i18n/index.ts';
import { useCallback, useEffect, useState } from 'react';
import type { Category, FlowKind, Importance, IncomeSource, Person, Symbol as SymbolRecord } from '@msave/shared';
import { classifierApi, photosApi } from '../shared/api/money.ts';
import { fileToDataUrl, usePhoto } from '../shared/api/photos.ts';
import { SlideOver } from '../widgets/SlideOver/SlideOver.tsx';
import { ApiRequestError } from '../shared/api/client.ts';

/**
 * Классификатор: категории расходов и доходов, источники дохода и люди.
 *
 * Удаление категории с операциями идёт только через перенос: сервер отвечает
 * отказом и числом операций, а здесь показывается выбор новой категории
 * (ТЗ 06:43).
 */
const PALETTE = [
  '#2f80ed', '#22c5dd', '#43c98b', '#f2c94c', '#f2994a', '#e8483d',
  '#9b51e0', '#eb5757', '#219653', '#56ccf2', '#bb6bd9', '#8b95a7',
];

const IMPORTANCE: { value: Importance; label: string }[] = [
  { value: 'high', get label() { return tr("Очень важная"); } },
  { value: 'normal', get label() { return tr("Нормальная"); } },
  { value: 'low', get label() { return tr("Неважная"); } },
];

type Tab = 'expense' | 'income' | 'sources' | 'persons';

export function ClassifierPage({ initialTab = 'expense', singleSection = false }: { initialTab?: Tab; singleSection?: boolean }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [categories, setCategories] = useState<Category[]>([]);
  const [symbols, setSymbols] = useState<SymbolRecord[]>([]);
  const [sources, setSources] = useState<IncomeSource[]>([]);
  const [persons, setPersons] = useState<Person[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [editor, setEditor] = useState<{ open: boolean; category: Category | null; kind: FlowKind }>({
    open: false,
    category: null,
    kind: 'expense',
  });
  const [removing, setRemoving] = useState<{ category: Category; operations: number } | null>(null);

  const load = useCallback(async () => {
    const [c, s, sr, p] = await Promise.all([
      classifierApi.categories(),
      classifierApi.symbols(),
      classifierApi.sources(),
      classifierApi.persons(),
    ]);
    setCategories(c.categories);
    setSymbols(language() === 'en' ? s.symbols.map(icon => ({
        ...icon,
        title: (symbolNames as Record<string, string>)[icon.id] ?? icon.id.replaceAll('_', ' '),
        keywords: icon.keywords + ' ' + icon.id + ' ' + icon.title,
      })) : s.symbols);
    setSources(sr.sources);
    setPersons(p.persons);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function remove(category: Category, moveTo?: string) {
    try {
      await classifierApi.deleteCategory(category.id, moveTo);
      setRemoving(null);
      await load();
      setError(null);
    } catch (e) {
      if (e instanceof ApiRequestError && e.code === 'conflict') {
        const details = e.details as { operations?: number } | undefined;
        setRemoving({ category, operations: details?.operations ?? 0 });
        return;
      }
      setError(e instanceof Error ? e.message : tr("Не удалось удалить категорию"));
    }
  }

  const shown = categories.filter((c) => c.kind === tab && !c.archived);

  return (
    <div className="clspage">
      {!singleSection && <div className="segmented">
        <button type="button" className={tab === 'expense' ? 'segmented__on' : ''} onClick={() => setTab('expense')}>
          {tr("Категории расходов")}
        </button>
        <button type="button" className={tab === 'income' ? 'segmented__on' : ''} onClick={() => setTab('income')}>
          {tr("Категории доходов")}
        </button>
        <button type="button" className={tab === 'sources' ? 'segmented__on' : ''} onClick={() => setTab('sources')}>
          {tr("Источники дохода")}
        </button>
        <button type="button" className={tab === 'persons' ? 'segmented__on' : ''} onClick={() => setTab('persons')}>
          {tr("Люди")}
        </button>
      </div>}

      {error && <p className="error">{error}</p>}

      {(tab === 'expense' || tab === 'income') && (
        <>
          <button
            type="button"
            className="btn btn--primary clspage__add"
            onClick={() => setEditor({ open: true, category: null, kind: tab })}
          >
            {tr("Завести категорию")}
          </button>

          <div className="cards">
            {shown.map((c) => (
              <article key={c.id} className="ccard" style={{ borderLeftColor: c.color }}>
                <div className="ccard__head">
                  <span className="ccard__glyph" aria-hidden="true">
                    {c.glyph ?? '•'}
                  </span>
                  <div>
                    <span className="ccard__name">{c.name}</span>
                    <span className="ccard__code">{c.code}</span>
                  </div>
                </div>
                <div className="ccard__meta">
                  <span className={`ccard__imp ccard__imp--${c.importance}`}>
                    {IMPORTANCE.find((i) => i.value === c.importance)?.label}
                  </span>
                  <span className="ccard__ops">
                    {c.operationsCount ?? 0} {plural(c.operationsCount ?? 0, tr("операция"), tr("операции"), tr("операций"))}
                  </span>
                </div>
                <div className="ccard__actions">
                  <button type="button" className="btn btn--ghost" onClick={() => setEditor({ open: true, category: c, kind: c.kind })}>
                    {tr("Править")}
                  </button>
                  <button type="button" className="btn btn--danger" onClick={() => void remove(c)}>
                    {tr("Удалить")}
                  </button>
                </div>
              </article>
            ))}
            {shown.length === 0 && (
              <p className="opform__empty">
                {tr("Категорий пока нет. Заведите первую — без неё нельзя записать операцию.")}
              </p>
            )}
          </div>
        </>
      )}

      {tab === 'sources' && (
        <SimpleList
          title={tr("Источник дохода")}
          items={sources.filter((s) => !s.archived).map((s) => ({ id: s.id, name: s.name }))}
          onCreate={async (name) => {
            await classifierApi.createSource(name);
            await load();
          }}
          onRename={async (id, name) => {
            await classifierApi.renameSource(id, name);
            await load();
          }}
          onArchive={async (id) => {
            await classifierApi.archiveSource(id);
            await load();
          }}
        />
      )}

      {tab === 'persons' && (
        <PersonList
          persons={persons.filter((p) => !p.archived)}
          onChanged={load}
        />
      )}

      <CategoryEditor
        state={editor}
        symbols={symbols}
        onClose={() => setEditor({ ...editor, open: false })}
        onSaved={async () => {
          setEditor({ ...editor, open: false });
          await load();
        }}
      />

      <SlideOver
        open={removing !== null}
        title={tr("Категория используется")}
        subtitle={
          removing
            ? tr("На неё ссылается {0} {1}", removing.operations, plural(removing.operations, tr("операция"), tr("операции"), tr("операций")))
            : ''
        }
        onClose={() => setRemoving(null)}
      >
        <p className="opform__empty">
          {tr("Выберите категорию, на которую перенести эти операции. Без переноса удалить нельзя: иначе записи остались бы без категории и выпали бы из всех отчётов.")}
        </p>
        <div className="opform__chips">
          {removing &&
            categories
              .filter((c) => c.kind === removing.category.kind && c.id !== removing.category.id && !c.archived)
              .map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="chip"
                  style={{ borderColor: c.color, color: c.color }}
                  onClick={() => void remove(removing.category, c.id)}
                >
                  {c.glyph && <span aria-hidden="true">{c.glyph} </span>}
                  {c.name}
                </button>
              ))}
        </div>
      </SlideOver>
    </div>
  );
}

function CategoryEditor({
  state,
  symbols,
  onClose,
  onSaved,
}: {
  state: { open: boolean; category: Category | null; kind: FlowKind };
  symbols: SymbolRecord[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState('');
  const [color, setColor] = useState(PALETTE[0]!);
  const [importance, setImportance] = useState<Importance>('normal');
  const [symbolId, setSymbolId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!state.open) return;
    setName(state.category?.name ?? '');
    setColor(state.category?.color ?? PALETTE[0]!);
    setImportance(state.category?.importance ?? 'normal');
    setSymbolId(state.category?.symbolId ?? null);
    setSearch('');
    setError(null);
  }, [state.open, state.category]);

  const found = symbols.filter(
    (s) =>
      search.trim() === '' ||
      s.title.toLowerCase().includes(search.toLowerCase()) ||
      s.keywords.toLowerCase().includes(search.toLowerCase()),
  );

  async function save() {
    setBusy(true);
    setError(null);
    try {
      if (state.category) {
        await classifierApi.updateCategory(state.category.id, { name, color, importance, symbolId });
      } else {
        await classifierApi.createCategory({ kind: state.kind, name, color, importance, symbolId });
      }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Не удалось сохранить"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SlideOver
      open={state.open}
      title={state.category ? tr("Правка категории") : tr("Новая категория")}
      subtitle={state.kind === 'expense' ? tr("Расходы") : tr("Доходы")}
      onClose={onClose}
      footer={
        <button type="button" className="btn btn--primary" disabled={!name.trim() || busy} onClick={() => void save()}>
          {tr("Сохранить")}
        </button>
      }
    >
      {error && <p className="error">{error}</p>}

      <label className="field">
        <span>{tr("Название")}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>

      <div className="field">
        <span>{tr("Цвет")}</span>
        <div className="palette">
          {PALETTE.map((c) => (
            <button
              key={c}
              type="button"
              className={`palette__dot${color === c ? ' palette__dot--on' : ''}`}
              style={{ background: c }}
              onClick={() => setColor(c)}
              aria-label={tr("Цвет {0}", c)}
            />
          ))}
          {/* Своя пипетка рядом с палитрой: ТЗ просит и палитру, и свободный
              выбор цвета в формате HEX (03:11) */}
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="palette__pick" />
        </div>
      </div>

      <div className="field">
        <span>{tr("Важность")}</span>
        <div className="segmented">
          {IMPORTANCE.map((i) => (
            <button
              key={i.value}
              type="button"
              className={importance === i.value ? 'segmented__on' : ''}
              onClick={() => setImportance(i.value)}
            >
              {i.label}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span>{tr("Символ")}</span>
        <input placeholder={tr("Поиск по названию")} value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="symbols">
          <button
            type="button"
            className={`symbols__cell${symbolId === null ? ' symbols__cell--on' : ''}`}
            onClick={() => setSymbolId(null)}
            title={tr("Без символа")}
          >
            •
          </button>
          {found.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`symbols__cell${symbolId === s.id ? ' symbols__cell--on' : ''}`}
              onClick={() => setSymbolId(s.id)}
              title={s.title}
            >
              {s.glyph}
            </button>
          ))}
        </div>
      </div>
    </SlideOver>
  );
}

function SimpleList({
  title,
  items,
  onCreate,
  onRename,
  onArchive,
}: {
  title: string;
  items: { id: string; name: string }[];
  onCreate: (name: string) => Promise<void>;
  onRename: (id: string, name: string) => Promise<void>;
  onArchive: (id: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState('');

  return (
    <div className="simple">
      <div className="simple__add">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={title}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && draft.trim()) {
              void onCreate(draft.trim()).then(() => setDraft(''));
            }
          }}
        />
        <button
          type="button"
          className="btn btn--primary"
          disabled={!draft.trim()}
          onClick={() => void onCreate(draft.trim()).then(() => setDraft(''))}
        >
          {tr("Добавить")}
        </button>
      </div>

      <ul className="simple__list">
        {items.map((item) => (
          <li key={item.id}>
            <input
              defaultValue={item.name}
              onBlur={(e) => {
                if (e.target.value.trim() && e.target.value !== item.name) {
                  void onRename(item.id, e.target.value.trim());
                }
              }}
            />
            <button type="button" className="btn btn--danger" onClick={() => void onArchive(item.id)} title={tr("Убрать из списка")}>
              ✕
            </button>
          </li>
        ))}
        {items.length === 0 && <p className="opform__empty">{tr("Список пуст.")}</p>}
      </ul>
    </div>
  );
}

function PersonList({ persons, onChanged }: { persons: Person[]; onChanged: () => Promise<void> }) {
  const [draft, setDraft] = useState('');

  return (
    <div className="simple">
      <div className="simple__add">
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={tr("Имя")} />
        <button
          type="button"
          className="btn btn--primary"
          disabled={!draft.trim()}
          onClick={async () => {
            await classifierApi.createPerson({ name: draft.trim() });
            setDraft('');
            await onChanged();
          }}
        >
          {tr("Добавить")}
        </button>
      </div>

      <div className="people">
        {persons.map((p) => (
          <PersonCard key={p.id} person={p} onChanged={onChanged} />
        ))}
        {persons.length === 0 && (
          <p className="opform__empty">
            {tr("Список пуст. Здесь заводят тех, на кого тратим: ребёнок, жена, родители.")}
          </p>
        )}
      </div>
    </div>
  );
}

function PersonCard({ person, onChanged }: { person: Person; onChanged: () => Promise<void> }) {
  const photo = usePhoto(person.photoId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    try {
      const { photoId } = await photosApi.upload(await fileToDataUrl(file));
      await classifierApi.updatePerson(person.id, { photoId });
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Не удалось загрузить фотографию"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="pcard">
      <label className="pcard__photo" title={tr("Фотография: ") + person.name}>
        {photo ? (
          <img src={photo} alt="" />
        ) : (
          <span className="pcard__empty" aria-hidden="true">
            {person.name.slice(0, 1)}
          </span>
        )}
        <input
          type="file"
          accept="image/*"
          aria-label={tr("Фотография: ") + person.name}
          className="pcard__file"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void upload(file);
          }}
        />
      </label>

      {person.isSelf && <small>{tr("Вы")}</small>}
      <input
        className="pcard__name"
        aria-label={tr("Имя человека")}
        defaultValue={person.name}
        onBlur={async (e) => {
          if (e.target.value.trim() && e.target.value !== person.name) {
            await classifierApi.updatePerson(person.id, { name: e.target.value.trim() });
            await onChanged();
          }
        }}
      />

      {error && <span className="pcard__error">{error}</span>}

      {!person.isSelf && <button
        type="button"
        className="btn btn--danger"
        aria-label={tr("Убрать из списка: ") + person.name}
        onClick={async () => {
          await classifierApi.archivePerson(person.id);
          await onChanged();
        }}
      >
        ✕
      </button>}
    </article>
  );
}

/** Русское склонение после числа. */
function plural(n: number, one: string, few: string, many: string): string {
  if (language() === 'en') return n === 1 ? one : many;
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}
