import type { Category } from '@msave/shared';
import { useSession } from '../../shared/auth/AuthContext.tsx';

export function CategoryChoice({ category, selected, onSelect, mobile = false }: {
  category: Category;
  selected: boolean;
  onSelect: () => void;
  mobile?: boolean;
}) {
  const { user } = useSession();
  const iconsOnly = category.kind === 'expense' && user?.settings.expenseCategoryIconsOnly === true;
  const glyph = category.glyph || (iconsOnly ? Array.from(category.name.trim())[0] || '○' : mobile ? '○' : '');
  const colors = selected ? { borderColor: category.color, background: category.color, color: '#fff' }
    : { borderColor: category.color, color: category.color };
  return (
    <button type="button" className={mobile ? undefined : selected ? 'chip chip--on' : 'chip'}
      data-icons-only={iconsOnly || undefined} style={mobile ? undefined : colors}
      aria-label={category.name} aria-pressed={selected} title={iconsOnly ? category.name : undefined} onClick={onSelect}>
      {glyph && <span aria-hidden="true">{glyph}</span>}{!iconsOnly && <>{glyph && !mobile ? ' ' : ''}{category.name}</>}
    </button>
  );
}
