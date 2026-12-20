import {splitPaint,joinPaint,wheel,none} from "../studio/colors";
import React, { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Palette, X } from "lucide-react";

const COLOR_GROUPS = [
  { name: "ألوان هادئة", colors: ["#ffffff", "#f8fafc", "#e2e8f0", "#fdf6e3", "#fef3c7", "#ffedd5", "#ffe4e6", "#fce7f3", "#f3e8ff", "#ede9fe", "#e0e7ff", "#dbeafe", "#e0f2fe", "#cffafe", "#ccfbf1", "#d1fae5", "#dcfce7", "#ecfccb"] },
  { name: "ألوان زاهية", colors: ["#f59e0b", "#f97316", "#ef4444", "#f43f5e", "#ec4899", "#d946ef", "#a855f7", "#8b5cf6", "#6366f1", "#3b82f6", "#0ea5e9", "#06b6d4", "#14b8a6", "#10b981", "#22c55e", "#84cc16", "#eab308", "#64748b"] },
  { name: "ألوان داكنة", colors: ["#111827", "#000000", "#334155", "#475569", "#78350f", "#9a3412", "#991b1b", "#9f1239", "#9d174d", "#86198f", "#6b21a8", "#5b21b6", "#3730a3", "#1e40af", "#075985", "#155e75", "#115e59", "#065f46"] },
];

export function normalizeHex(value: string): string | null {
  const hex = value.trim().replace(/^#/, "");
  if (/^[a-f\d]{3}$/i.test(hex)) return "#" + [...hex].map(char => char + char).join("").toLowerCase();
  return /^[a-f\d]{6}$/i.test(hex) ? "#" + hex.toLowerCase() : null;
}

interface Props {
 label:string; value:string; onChange:(color:string)=>void; textColors?:boolean;
 defaultColor?:string; gradients?:boolean; preview?:(v:string|null)=>void;
}
const checker="repeating-conic-gradient(#e2e8f0 0% 25%,white 0% 50%) 0 0/12px 12px";
function stored(key:string):string[]{
 try{return JSON.parse(localStorage.getItem(key)||"[]").filter((v:unknown)=>typeof v==="string"&&/^#[a-f0-9]{6}([a-f0-9]{2})?$/i.test(v)).slice(0,18)}catch{return []}
}
function save(key:string,values:string[]){try{localStorage.setItem(key,JSON.stringify(values.slice(0,18)))}catch{}}
const byte=(v:number)=>Math.round(v).toString(16).padStart(2,"0");
function rgbOf(v:string){return [1,3,5].map(i=>parseInt(v.slice(i,i+2),16))}
export default function LedgerColorPicker(props:Props){
 const [open,setOpen]=useState(false),trigger=useRef<HTMLButtonElement>(null);
 return <>
 <button type="button" ref={trigger} aria-label={props.label} aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(true)}
 className="inline-flex items-center gap-1 rounded-lg border bg-white px-2 py-1 text-xs font-bold text-slate-700">
 {props.label}<span style={{background:checker}} className="overflow-hidden rounded-md border"><span className="block h-6 w-7" style={{background:props.value||props.defaultColor||"transparent"}}/></span><Palette size={14}/></button>
 {open&&createPortal(<ColorDialog {...props} close={()=>{props.preview?.(null);setOpen(false);trigger.current?.focus({preventScroll:true})}}/>,document.body)}
 </>
}

function ColorDialog({label,value,onChange,defaultColor="",textColors,gradients,preview,close}:Props&{close:()=>void}){
 const [paint,setPaint]=useState(()=>splitPaint(value||defaultColor||"#17283a"));
 const [end,setEnd]=useState<"a"|"b">("a"),[reset,setReset]=useState(false);
 const [favorites,setFavorites]=useState(()=>stored("master.favoriteColors"));
 const [custom,setCustom]=useState(false),[error,setError]=useState("");
 const [hex,setHex]=useState(paint.a);
 const current=paint[end],rgb=rgbOf(current),alpha=current.slice(7)||"ff";
 const draft=reset?defaultColor:joinPaint(paint);
 const [brightness,setBrightness]=useState(Math.max(...rgb)/255);
 const lastHue=useRef("#ff0000");
 const dialogRef=useRef<HTMLDivElement>(null),titleId=useId(),hexId=useId();
 const validHex=normalizeHex(hex)||(/^#[a-f0-9]{8}$/i.test(hex)?hex.toLowerCase():null);
 function change(next:typeof paint,key=end){
  setReset(false);setPaint(next);setEnd(key);setHex(next[key]);preview?.(joinPaint(next));
  const channels=rgbOf(next[key]),max=Math.max(...channels);
  if(max)lastHue.current="#"+channels.map(c=>byte(255*c/max)).join("");
  setBrightness(max/255)
 }
 function selectColor(v:string){change({...paint,[end]:v})}
 function channel(i:number,v:number){
  const next=[...rgb];next[i]=Math.min(255,Math.max(0,v));
  selectColor("#"+next.map(byte).join("")+current.slice(7))
 }
 function pick(e:React.PointerEvent<HTMLDivElement>){
  if(e.type==="pointerdown")e.currentTarget.setPointerCapture(e.pointerId);
  if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
  const r=e.currentTarget.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*2-1,y=(e.clientY-r.top)/r.height*2-1;
  const h=(Math.atan2(y,x)*180/Math.PI+360)%360,s=Math.min(1,Math.hypot(x,y));
  selectColor(wheel(h,s,brightness||1)+current.slice(7))
 }
 async function sample(){
  const Eye=(window as any).EyeDropper;
  if(Eye){try{selectColor((await new Eye().open()).sRGBHex);return}catch(e){if((e as Error).name==="AbortError")return}}
  setError("اختر نقطة من صورة التصميم أدناه");setSampling(true)
 }
 const [sampling,setSampling]=useState(false),copy=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
  if(!sampling)return;
  const src=Array.from(document.querySelectorAll("canvas")).find(c=>c!==copy.current&&c.getBoundingClientRect().width>0);
  const dest=copy.current;
  if(!src||!dest){setError("افتح التصميم أولاً لسحب لون منه");setSampling(false);return}
  dest.width=Math.min(800,src.width);dest.height=Math.round(dest.width*src.height/src.width);
  dest.getContext("2d")?.drawImage(src,0,0,dest.width,dest.height)
 },[sampling]);
 const onClose=close;
  useEffect(() => {
    const dialog = dialogRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog?.focus();
    const keyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); onClose(); }
      if (event.key !== "Tab" || !dialog) return;
      const controls = Array.from(dialog.querySelectorAll('button:not(:disabled), input:not(:disabled), [tabindex="0"]')) as HTMLElement[];
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog)) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", keyDown);
    return () => { document.removeEventListener("keydown", keyDown); document.body.style.overflow = previousOverflow; };
    // The dialog is mounted for one picker session; callbacks belong to its trigger.
  }, []);
  const groups = textColors ? [COLOR_GROUPS[2], COLOR_GROUPS[1], COLOR_GROUPS[0]] : COLOR_GROUPS;
 const btn=(name:string,fn:()=>void,active=false)=><button key={name} type="button" aria-pressed={active} onClick={fn} className={"rounded-lg border px-2 py-2 text-xs font-bold "+(active?"border-blue-600 bg-blue-50 text-blue-800":"bg-white text-slate-700")}>{name}</button>;
 function swatches(name:string,colors:string[]){
  return colors.length>0&&<section key={name}><h4 className="mb-1 text-xs font-bold text-slate-600">{name}</h4>
   <div className="grid grid-cols-9 gap-1.5">{colors.map(c=><button type="button" key={c} title={c} aria-label={"اختيار اللون "+c} aria-pressed={current===c} onClick={()=>selectColor(c)}
    className="aspect-square rounded-lg border border-black/10" style={{background:checker}}><span className="flex h-full items-center justify-center rounded-lg" style={{background:c}}>{current===c&&<Check size={15} className="rounded-full bg-white text-blue-700"/>}</span></button>)}</div></section>
 }
 return <div className="fixed inset-0 flex items-end justify-center bg-slate-950/25 sm:items-center sm:justify-start sm:p-4 no-print" style={{zIndex:2147483647}}
 onKeyDown={e=>{if(e.key!=="Tab")e.stopPropagation();if(e.key==="Escape")close()}} onClick={e=>{e.stopPropagation();if(e.target===e.currentTarget)close()}} dir="rtl">
 <div role="dialog" ref={dialogRef} tabIndex={-1} aria-modal="true" aria-labelledby={titleId} style={{maxHeight:"min(82dvh,730px)"}} className="flex w-full max-w-sm flex-col overflow-hidden rounded-t-2xl bg-white text-sm text-slate-800 shadow-2xl outline-none sm:rounded-2xl">
  <header className="flex items-center justify-between gap-2 border-b p-3">
   <strong id={titleId}>{label}</strong>
   <span className="rounded-lg border" style={{background:checker}}><span className="block rounded-lg px-3 py-2 font-bold" style={textColors?{color:draft,background:rgb.reduce((a,b)=>a+b)>500?"#17283a":"white"}:{background:draft,minWidth:86,height:36}}>{textColors?"أبجد 123":""}</span></span>
   <button type="button" aria-label="إغلاق لوحة الألوان" onClick={close}><X/></button>
  </header>
  <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain p-3">
   <div className="flex flex-wrap gap-1">{btn("بلا لون",()=>change({...paint,mode:"solid",a:none},"a"),draft===none)}
    {btn("افتراضي",()=>{setReset(true);setEnd("a");const next=splitPaint(defaultColor);setPaint(next);setHex(next.a);preview?.(defaultColor)},reset)}
    {btn("لون مخصص",()=>setCustom(!custom),custom)}{btn("سحب لون",sample)}</div>
   {error&&<p role="status">{error}</p>}
   {sampling&&<canvas ref={copy} className="w-full cursor-crosshair" onClick={e=>{
    const c=e.currentTarget,r=c.getBoundingClientRect();
    try{const data=c.getContext("2d")!.getImageData((e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height,1,1).data;
    selectColor("#"+Array.from(data.slice(0,3)).map(byte).join(""));setError("")}catch{setError("تعذّر قراءة الصورة")}setSampling(false)
   }}/>}
   {gradients&&<div className="space-y-2 rounded-xl bg-slate-50 p-2">
    <div className="flex gap-1">{["solid","linear","radial"].map((m,i)=>btn(["ثابت","تدرج خطي","تدرج دائري"][i],()=>change({...paint,mode:m},"a"),paint.mode===m))}</div>
    {paint.mode!=="solid"&&<div className="flex flex-wrap items-center gap-1">{btn("البداية",()=>change(paint,"a"),end==="a")}{btn("النهاية",()=>change(paint,"b"),end==="b")}
    {paint.mode==="linear"&&<label className="flex items-center gap-1">الاتجاه {paint.angle}°<input className="w-24" dir="ltr" type="range" min="0" max="360" value={paint.angle} onChange={e=>change({...paint,angle:+e.target.value})}/></label>}</div>}
   </div>}
   <label className="flex items-center gap-2 text-xs">العتامة <input type="range" dir="ltr" className="min-w-0 flex-1" min={0} max={255} value={parseInt(alpha,16)} onChange={e=>selectColor(current.slice(0,7)+byte(+e.target.value))}/>{Math.round(parseInt(alpha,16)/2.55)}%</label>
   {custom&&<div className="space-y-2 rounded-xl bg-slate-50 p-3">
    <div aria-label="عجلة الألوان" className="mx-auto h-36 w-36 touch-none rounded-full" style={{background:"radial-gradient(circle closest-side,white,transparent),conic-gradient(from 90deg,red,yellow,lime,cyan,blue,magenta,red)",filter:"brightness("+Math.max(.15,brightness)+")"}} onPointerDown={pick} onPointerMove={pick}/>
    <label className="flex gap-2">السطوع<input dir="ltr" type="range" min="0" max="255" value={Math.round(brightness*255)} onChange={e=>{
     const max=Math.max(...rgb),base=max?rgb:rgbOf(lastHue.current);
     if(max)lastHue.current="#"+rgb.map(v=>byte(v*255/max)).join("");
     selectColor("#"+base.map(v=>byte(v*Number(e.target.value)/(max||255))).join("")+current.slice(7))
    }}/></label>
    <div dir="ltr" className="flex gap-2">{rgb.map((v,i)=><label key={i} className="flex min-w-0 items-center gap-1">{"RGB"[i]}<input type="number" min="0" max="255" value={v} onChange={e=>channel(i,+e.target.value)} className="w-full rounded border p-1 text-base"/></label>)}</div>
    <label htmlFor={hexId}>HEX</label><input dir="ltr" id={hexId} value={hex} maxLength={9} className="w-full rounded border p-2 text-center font-mono text-base" onChange={e=>{
     const raw=e.target.value,c=normalizeHex(raw)||(/^#[a-f0-9]{8}$/i.test(raw)?raw:null);
     if(c)selectColor(c);setHex(raw)
    }}/>
    {!validHex&&<p role="alert">أدخل رمزاً مثل #14B8A6</p>}
   </div>}
   {btn(favorites.includes(current)?"★ إزالة من المفضلة":"☆ حفظ في المفضلة",()=>{
    const next=favorites.includes(current)?favorites.filter(c=>c!==current):[current,...favorites].slice(0,18);
    save("master.favoriteColors",next);setFavorites(next)
   })}
   {swatches("المفضلة",favorites)}{swatches("مؤخراً",stored("master.recentColors"))}
   {groups.map(g=>swatches(g.name,g.colors))}
  </div>
  <footer className="flex gap-2 border-t p-3" style={{paddingBottom:"max(12px,env(safe-area-inset-bottom))"}}>
   <button type="button" disabled={!validHex} className="flex-1 rounded-xl bg-blue-600 p-2 font-bold text-white disabled:opacity-40" onClick={()=>{
    save("master.recentColors",Array.from(new Set([paint.a,...(paint.mode==="solid"?[]:[paint.b]),...stored("master.recentColors")])));
    close();onChange(draft)
   }}>تطبيق اللون</button>{btn("إلغاء",close)}
  </footer>
 </div></div>
}
