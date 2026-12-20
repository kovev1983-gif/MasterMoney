import { tr } from '../shared/i18n/index.ts';
import { ThemeSettings } from '../shared/appearance/ThemeSettings.tsx';
import { useEffect, useState, type CSSProperties } from 'react';
import type { UserSettings } from '@msave/shared';
import { meApi } from '../shared/api/client.ts';
import { photosApi } from '../shared/api/money.ts';
import { fileToDataUrl, usePhoto } from '../shared/api/photos.ts';
import { useSession } from '../shared/auth/AuthContext.tsx';

const shapes = {
  dollars:'<path d="M9 2v14m3-11c-5-4-10 3-3 4s4 8-3 5"/>',
  rubles:'<path d="M6 15V3h5a3.6 3.6 0 0 1 0 7H4m0 2.5h8"/>',
  coins:'<ellipse cx="8" cy="5" rx="6" ry="2.5"/><path d="M2 5v5c0 3 12 3 12 0V5M2 7.5c0 3 12 3 12 0"/>',
  cards:'<rect x="1" y="3" width="15" height="10" rx="2"/><path d="M2 6h13M4 10h3"/>',
  chart:'<path d="M2 2v12h14M4 10l4-4 3 2 5-6"/>',
};
const patterns = {get plain() { return tr("Без рисунка"); },get dots() { return tr("Точки"); },get dollars() { return tr("Доллары"); },get rubles() { return tr("Рубли"); },get coins() { return tr("Монеты"); },get cards() { return tr("Карты"); },get chart() { return tr("Графики"); },get mix() { return tr("Финансы"); }};
const colors = {get '#f4f7fb'() { return tr("Облачный"); },get '#d9e8f4'() { return tr("Голубой"); },get '#d8eee4'() { return tr("Мятный"); },get '#f4e8d4'() { return tr("Песочный"); },get '#f4dfe4'() { return tr("Розовый"); },get '#e9e0f5'() { return tr("Сиреневый"); },get '#e5ebd6'() { return tr("Фисташковый"); }};
function patternImage(key:string) {
  if (key === 'dots') return 'radial-gradient(circle, #53677858 1px, transparent 1.25px)';
  if (key !== 'mix' && !Object.hasOwn(shapes,key)) return 'none';
  const marks = key === 'mix' ? Object.values(shapes) : [shapes[key as keyof typeof shapes]];
  const art = [[5,5,-12],[37,13,12],[18,39,8],[53,47,-10],[35,65,-12],[2,69,13]]
    .map(([x,y,r],i) => '<g transform="translate('+x+' '+y+') scale(.65) rotate('+r+' 8 8)">'+marks[i%marks.length]+'</g>').join('');
  return 'url("data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="72" height="84" fill="none" stroke="#526675" opacity=".24" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+art+'</svg>')+'")';
}
function wallpaper(color:string, pattern:string, photo:string|null):CSSProperties {
  const layers = [patternImage(pattern)];
  if (photo) layers.push('linear-gradient(#ffffffa0,#ffffffa0)', 'url("'+photo+'")');
  return {'--paper-color':color, '--paper-image':layers.join(', '), '--paper-size':(pattern==='dots'?'13px 13px':'72px 84px')+', cover, cover'} as CSSProperties;
}
export function useWallpaper() {
  const settings = useSession().user?.settings ?? {};
  const photo = usePhoto(settings.backgroundPhotoId);
  return wallpaper(settings.backgroundColor ?? 'var(--bg)',settings.backgroundPattern ?? 'plain',photo);
}
export function Appearance() {
  const {user,setUser} = useSession();
  const saved = user?.settings ?? {};
  const [color,setColor] = useState<string | null>(saved.backgroundColor ?? null);
  useEffect(() => { setColor(saved.backgroundColor ?? null); }, [saved.backgroundColor]);
  const [pattern,setPattern] = useState(saved.backgroundPattern ?? 'plain');
  const [photoId,setPhotoId] = useState(saved.backgroundPhotoId ?? null);
  const existing = usePhoto(photoId);
  const [file,setFile] = useState<File|null>(null);
  const [preview,setPreview] = useState<string|null>(null);
  const [busy,setBusy] = useState(false);
  const [status,setStatus] = useState('');
  useEffect(() => { if (!file) { setPreview(null); return; }
    const url = URL.createObjectURL(file); setPreview(url); return () => URL.revokeObjectURL(url);
  },[file]);
  async function apply() {
    setBusy(true); setStatus('');
    try {
      const id = file ? (await photosApi.upload(await fileToDataUrl(file,1024))).photoId : photoId;
      const settings:UserSettings = {backgroundColor:color,backgroundPattern:pattern,backgroundPhotoId:id};
      setUser((await meApi.patch({settings})).user); setPhotoId(id); setFile(null); setStatus(tr("Фон сохранён"));
    } catch (e) { setStatus(e instanceof Error ? e.message : tr("Не удалось сохранить фон")); }
    finally { setBusy(false); }
  }
  return <><ThemeSettings /><fieldset className="appearance" disabled={busy}>
    <div className="wallpaper appearance-preview" aria-label={tr("Предпросмотр фона")} style={wallpaper(color ?? 'var(--bg)',pattern,preview ?? existing)} />
    <strong>{tr("Цвет фона")}</strong><div className="color-swatches"><button type="button" aria-label={tr("Фон темы")} title={tr("Фон темы")} aria-pressed={color===null}
      onClick={() => {setColor(null);setStatus('');}} style={{background:'var(--bg)'}}>{color===null?'✓':''}</button>{Object.entries(colors).map(([value,name]) =>
      <button key={value} type="button" title={name} aria-label={name} aria-pressed={color===value} style={{backgroundColor:value}}
        onClick={() => {setColor(value);setStatus('');}}>{color===value?'✓':''}</button>)}</div>
    <label className="field">{tr("Рисунок")}<select value={pattern} onChange={e => {setPattern(e.target.value);setStatus('');}}>
      {Object.entries(patterns).map(([id,label]) => <option key={id} value={id}>{label}</option>)}</select></label>
    <div className="appearance-actions"><label className="btn btn--ghost file-choice">{tr("Своя картинка")}<input aria-label={tr("Своя картинка")} type="file" accept="image/*"
      onChange={e => {setFile(e.target.files?.[0] ?? null);e.target.value='';setStatus('');}} /></label>
      {(file || photoId) && <button className="btn btn--ghost" type="button" onClick={() => {setPhotoId(null);setFile(null);setStatus('');}}>{tr("Убрать картинку")}</button>}</div>
    <button type="button" className="btn btn--primary" onClick={() => void apply()}>{busy?tr("Сохранение…"):tr("Применить фон")}</button>
    {status && <span role="status">{status}</span>}
  </fieldset></>;
}
