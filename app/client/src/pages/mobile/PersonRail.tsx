import { tr } from '../../shared/i18n/index.ts';
import { useLayoutEffect, useRef, useState } from 'react';
import type { Person } from '@msave/shared';
import { usePhoto } from '../../shared/api/photos.ts';
import { Icon } from '../../widgets/AppShell/Icon.tsx';
import { SlideOver } from '../../widgets/SlideOver/SlideOver.tsx';

function PersonChoice({ person, selected, onSelect }: {
  person: Person; selected: boolean; onSelect: (id: string) => void;
}) {
  const photo = usePhoto(person.photoId);
  return <button type="button" className="person-choice" aria-pressed={selected} onClick={() => onSelect(person.id)}>
    <span className="person-avatar" aria-hidden="true">{photo ? <img src={photo} alt="" /> : person.name.trim().slice(0, 1)}</span>
    <span>{person.name}{person.isSelf && <small>{tr("Вы")}</small>}</span>
  </button>;
}
export function PersonRail({ persons, selected, onSelect }: { persons: Person[]; selected: string; onSelect: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const rail = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const container = rail.current;
    const choice = container?.querySelector<HTMLButtonElement>('button[aria-pressed=true]');
    if (!container || !choice) return;
    const viewport = container.getBoundingClientRect();
    const item = choice.getBoundingClientRect();
    if (item.left < viewport.left) container.scrollLeft += item.left - viewport.left;
    else if (item.right > viewport.right) container.scrollLeft += item.right - viewport.right;
  }, [selected, persons]);
  function choose(id: string) { onSelect(id); setOpen(false); }
  function choices() {
    return <>{persons.map(p => <PersonChoice key={p.id} person={p} selected={selected === p.id} onSelect={choose} />)}
      <button type="button" className="person-choice" aria-pressed={!selected} onClick={() => choose('')}>{tr("Не указано")}</button></>;
  }
  return <div>
    <strong>{tr("На кого потрачено")}</strong>
    <div className="person-picker"><button type="button" aria-label={tr("Выбрать человека из списка")} className="person-open" onClick={() => setOpen(true)}><Icon name="profile" /></button>
      <div ref={rail} className="person-rail" role="group" aria-label={tr("На кого потрачено")}>{choices()}</div>
    </div>
    <SlideOver open={open} title={tr("На кого потрачено")} onClose={() => setOpen(false)}>
      <div className="person-list">{open && choices()}</div>
    </SlideOver>
  </div>;
}
