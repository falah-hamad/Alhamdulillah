import {movementSummaryFields,orderedMovementSummaryFields,moveMovementSummaryField} from "../lib/movementPrintSummary";
import {readyMovementTemplate,movementSample,movementPresets} from "./movementPresets";
import {returnPresets,returnSample,readyReturnTemplate} from "./returnPresets";
import FloatingTools from "./FloatingTools";
import PageReader from "./PageReader";
import {InvoiceFontPicker,useInvoiceFonts} from "./InvoiceFontPicker";
import {zones,areaOf,enableZones,matches,numberSpace,repeats,type Zone} from "./zones";
import {ZoneGuides,zoneBounds} from "./ZoneGuides";
import {DocumentText} from "./DocumentText";
import {place,fitSheet} from "./insertion";
import BorderPalette from "./BorderPalette";
import {ArrowRight} from "lucide-react";
import {selectionKeys,selectCells} from "./tableSelection";
import TableHandles from "./TableHandles";
import {pattern,styles,resizeColumns,type Stroke,type Region} from "./tableEditing";
import LedgerColorPicker from "../components/LedgerColorPicker";
import { templateDesign,savePrintDesign } from "./invoiceDesign";
import {bounds,translate,handles,resizeBox,units,contexts,type Rect} from "./geometry";
import {Glyph,group,officeTabs,labelOf} from "./Commands";
import {paymentPlacements,totalsPlacements,placement} from "./documentPlacement";
import {openAccountSample} from "./model";
import {cellStyle} from "./model";
import {defaultReceiptDesign,normalizeReceiptDesign,reorderReceipt,toggleReceiptField,editReceiptText,receiptModes,receiptField, type ReceiptDesign,type ReceiptSelection,type ReceiptText,type ReceiptPart,type ReceiptMode} from "./receiptDesign";
import {receiptPresets,applyReceiptPreset} from "./receiptPresets";
import {settlementFields,selectedSettlementFields,type SettlementField} from "./settlementPresentation";
import {Move,RotateCw,Paintbrush} from "lucide-react";
import {createPortal} from "react-dom";
import Toolbox,{Rail,icons} from "./Toolbox";
type Panel="zones"|"context"|"all"|"detail";
import React,{useEffect,useRef,useState} from "react";
import {Undo2,Redo2,Save,Eye,FileText,ImagePlus,Table2,Receipt,User,Type,Braces,QrCode,PenLine,EyeOff,Lock,Unlock,LayoutGrid,Plus,Palette,Layers,Search,ChevronUp,ChevronDown,Printer,X,Maximize2,Minimize2} from "lucide-react";
import {block,column,dimensions,kinds,palettes,papers,parseDesign,preset,resize,sample,uid,values,type Block,type Design,type Doc,type ElementKind} from "./model";
import {attachBelow,tableEnds,tables,source,invoiceColumns,type Paper,type Box} from "./layout";
import {download,output,paint,plan,readImage,compactPictures,type Output} from "./paint";
import {tabNames,tabs,type Tab} from "./tabs";
import type {SystemSettings} from "../types";
import type {PrintKind} from "../lib/templatePrintData";
import {defaultPrintTemplate,type PrintTemplate} from "../lib/documentTemplates";
import "./studio.css";
import "./ribbon.css";

type Props={key?:string;kind:PrintKind;settings:SystemSettings;account?:string;initial:PrintTemplate;documents:Doc[];docId:string;close:()=>void;save:(next:PrintTemplate[])=>Promise<string>};
const limit=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
function NumberTool({v,min,max,step,fn}:{v:number;min:number;max:number;step:number;fn:(n:number)=>void}){
 const [draft,set]=useState<string|null>(null);
 return <input type="number" value={draft??Number(v.toFixed(3))} min={min} max={max} step={step}
 onChange={e=>{const value=e.target.value;set(value);if(value&&+value>=min&&+value<=max)fn(+value)}}
 onBlur={()=>{if(draft&&+draft!==v)fn(limit(+draft,min,max));set(null)}}
 onKeyDown={e=>{if(e.key==="Enter")e.currentTarget.blur()}}/>
}
const clone=(b:Block)=>({...b,id:uid(),group:""});
const moneyFields=["الإجمالي","المسدّد","المتبقي","الصافي","قبل الخصم","الخصم","الكمية","عدد البنود","دفعة مقدمة"];
function picture(src:string,alt:string){return src?<img src={src} alt={alt}/>:null}
export function Sheet({d,settings,page,index,count,live=false,inspect}: {inspect?:(row:number)=>void;live?:boolean;d:Design;settings:SystemSettings;page:Paper;index:number;count:number}){
 const ref=useRef<HTMLCanvasElement>(null),[err,fail]=useState("");
 useEffect(()=>{let alive=true;
 const timer=setTimeout(()=>{document.fonts.ready.then(()=>paint(d,page,settings,index,count,5,true)).then(c=>{
   const target=ref.current;if(!target||!alive)return;
   target.width=c.width;target.height=c.height;target.getContext("2d")!.drawImage(c,0,0);fail("")
 }).catch(e=>{if(alive)fail(String(e))})},live?0:40);
 return ()=>{alive=false;clearTimeout(timer)}
 },[page,d,settings,index,count,live]);
 return <><canvas aria-hidden="true" ref={ref} style={{width:"100%",height:"100%",display:"block",pointerEvents:"none"}}/><DocumentText d={d} page={page} index={index} count={count} inspect={inspect}/>{err&&<strong className="ps-error">{err}</strong>}</>
}
function ReceiptPresetSample({id,design:source,settings}:{id:string;design:Design;settings:SystemSettings}){
 const preview=React.useMemo(()=>{
  try{
   const d={...source,paper:"A5",width:148,height:210,landscape:false,auto:false,top:2,bottom:2,left:3,right:3,
    sections:false,head:0,footer:0,pageNumbers:false,frame:"بدون",background:"#ffffff",gradient:"",picture:"",watermark:"",waterImage:"",ink:false,gray:false,
    settlementDisplay:true,settlementRepeat:"بعد كل تسديد",settlementFields:"المتبقي قبل التسديد|المسدّد|المتبقي بعد التسديد",
    blocks:[{...block("table"),header:false,gap:0,row:5}],currency:false};
   const r=defaultReceiptDesign(d);r.fields[0].label="المجموع قبل التسديد";
   d.settlementDesign=applyReceiptPreset(r,id);
   const example=sample(1);example.settlementTimeline={lines:[{index:0,id:"sample-1",amount:100000,at:"2026-12-01"}],
     receipts:[{id:"sample-receipt",amount:50000,date:"2026-12-02",ledgerAfterRowId:"sample-1"}],net:100000,paid:50000,discount:0};
   const result=plan(d,example,settings);
   const first=result.pages.flatMap(p=>p.boxes).find(q=>q.receipt?.part==="background");
   if(!first)return null;
   const parts=result.pages.flatMap(p=>p.boxes).filter(q=>q.receipt?.instance===first.receipt?.instance);
   const paper:Paper={width:first.w,height:first.h,boxes:parts.map(q=>({...q,x:q.x-first.x,y:q.y-first.y}))};
   return {d,paper};
  }catch{return null}
 },[id,source.font,source.digits,source.decimals,source.separator,settings.currency]);
 if(!preview)return <span className="receipt-preset-fallback">معاينة النمط</span>;
 return <div aria-hidden="true" className="receipt-preset-sample" style={{aspectRatio:preview.paper.width+"/"+preview.paper.height}}>
  <Sheet d={preview.d} page={preview.paper} settings={settings} index={0} count={1}/>
 </div>
}
function ReceiptPresetGallery({d,settings,close,apply}:{d:Design;settings:SystemSettings;close:()=>void;apply:(id:string)=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{ref.current?.showModal()},[]);
 return createPortal(<dialog ref={ref} className="receipt-preset-gallery" dir="rtl" aria-label="أنماط التسديد الجاهزة" onClose={close} onClick={e=>{if(e.target===e.currentTarget)ref.current?.close()}}>
  <header><div><h2>أنماط التسديد الجاهزة</h2><p>اختر تصميماً ثم عدّل تفاصيله حسب رغبتك.</p></div><button type="button" aria-label="إغلاق الأنماط" onClick={()=>ref.current?.close()}><X size={22}/></button></header>
  <div className="receipt-preset-grid">{receiptPresets.map(p=><button type="button" key={p.id} aria-label={"تطبيق "+p.name} className="receipt-preset-tile" onClick={()=>{apply(p.id);ref.current?.close()}}>
    <ReceiptPresetSample id={p.id} design={d} settings={settings}/>
    <span className="receipt-preset-info"><strong>{p.name}</strong><span>{p.description}</span></span>
   </button>)}</div>
  <footer>الأرقام المعروضة أمثلة. اختيار النمط لا يغيّر بيانات التسديد أو الحقول التي اخترتها، ويمكن التراجع عنه.</footer>
 </dialog>,document.body)
}
export default function Studio({kind,settings,account,initial,documents,docId,close,save}:Props){
 const saved=settings.documentTemplates?.print||[],key="master-studio:"+JSON.stringify([account||"local",kind]);
 const [t,setT]=useState(initial),[d,set]=useState<Design>(()=>fitSheet(initial.design?templateDesign(initial,kind):enableZones(templateDesign(initial,kind))));
 const [zone,setZone]=useState<Zone|null>(null);
 const [receiptSelection,setReceiptSelection]=useState<ReceiptSelection|null>(null);
 const [receiptTab,setReceiptTab]=useState("التخطيط");
 const [receiptGallery,showReceiptGallery]=useState(false);
 const receiptDrag=useRef<{pointer:number;startX:number;startY:number;next:ReceiptDesign;make:(dx:number,dy:number)=>ReceiptDesign}|null>(null);
 const lastTap=useRef({at:0,x:0,y:0});
 const [tab,main]=useState<Tab>("التنسيق"),[sub,section]=useState(initial.id?"الحفظ":"جديد");
 const [ids,select]=useState<string[]>([]),[multi,multiple]=useState(false),[col,pickCol]=useState(0);
 const [docKey,pickDoc]=useState(docId||"demo"),[zoom,scale]=useState(100),[page,flip]=useState(0);
 const [sectionName,setSectionName]=useState("");
 const railOffset=useRef(0);
 const [target,focusGroup]=useState("");
 const [tool,setTool]=useState(""),[row,setRow]=useState(0);
 const [open,expand]=useState(true),[preview,view]=useState(false),[full,maximize]=useState(true);
 const [panel,setPanel]=useState<Panel>("detail"),[query,setQuery]=useState("");
 useEffect(()=>{
  if(!full)return;
  const old=document.body.style.overflow;
  document.body.style.overflow="hidden";
  return ()=>{document.body.style.overflow=old}
 },[full]);
 const [snap,grid]=useState(false),[ruler,rule]=useState(false),[safe,guide]=useState(true);
 const [copies,copyCount]=useState(1),[range,setRange]=useState(""),[unit,measure]=useState("mm");
 const [busy,lock]=useState(false),[msg,status]=useState(""),[style,copyStyle]=useState<Partial<Block>>({});
 const [confirm,ask]=useState<{msg:string;fn:()=>void}|null>(null);
 const [filter,search]=useState(""),[dirty,mark]=useState(false);
 const undo=useRef<Design[]>([]),redo=useRef<Design[]>([]),board=useRef<HTMLDivElement>(null);
 const [draft,setDraft]=useState(()=>localStorage.getItem(key+":draft"));
 const [versions,history]=useState<{name:string;at:string;design:Design}[]>(()=>{try{return JSON.parse(localStorage.getItem(key+":history")||"[]")}catch{return []}});
 const [theme,setTheme]=useState(()=>localStorage.getItem(key+":theme"));
 const [writing,write]=useState("");
 const [textCode,code]=useState("");
 const index=useInvoiceFonts(d);
 const doc:Doc=React.useMemo(()=>documents.find(r=>r.id===docKey)||(kind==="salesReturns"?returnSample:kind==="invoiceMovements"?movementSample:kind==="openAccount"?openAccountSample:sample)(docKey==="multi"?300:docKey==="long"?100:docKey==="one"?1:3),[documents,docKey,kind]);
 const data=values(doc,settings);
 const selected:Block|undefined=d.blocks.find((b:Block)=>b.id===ids[0]);
 const isTable=selected&&tables.includes(selected.type);
 const [width,paperH]=dimensions(d),inside=width-d.left-d.right;
 const [tint,tryTint]=useState<Design|null>(null),samplingColor=useRef(false);
 const displayed=tint||d;
 const result:{pages:Paper[];warnings:string[]}=React.useMemo(()=>{try{return plan(displayed,doc,settings)}catch(e){return {pages:[],warnings:[String(e)]}}},[displayed,doc,settings,index]);
 const pageNo=Math.min(page,Math.max(0,result.pages.length-1)),paper=result.pages[pageNo];
 function local(k:string,v:string){try{localStorage.setItem(key+k,v);return true}catch{status("مساحة الجهاز غير كافية لحفظ النسخة المحلية");return false}}
 useEffect(()=>{
   if(!dirty)return;
   const timer=setTimeout(()=>{const raw=JSON.stringify({t:{...t,design:undefined},design:d});if(local(":draft",raw))setDraft(raw)},600);
   return ()=>clearTimeout(timer)
 },[d,t,dirty]);
 function change(next:Design){
  next=fitSheet(next);
  if(samplingColor.current){tryTint(next);return}
  undo.current=[...undo.current.slice(-39),d];redo.current=[];set(next);mark(true);status("")
 }
 function moveHistory(back=true){
  setReceiptSelection(null);
  const a=back?undo:redo,b=back?redo:undo,v=a.current.pop();if(v){b.current.push(d);set(v);select(ids.filter(id=>v.blocks.some(x=>x.id===id)));mark(true)}
 }
 function patch(x:Partial<Design>){
  if(!x.blocks||!paper){change({...d,...x});return}
  const ends=tableEnds(result.pages),before=new Map<string,Block>(d.blocks.map(b=>[b.id,b] as const));
  const blocks=x.blocks.map(b=>{
    const old=before.get(b.id);
    if(b.placement!=="free"||b.type==="table"||b.type==="break"||areaOf(b)!==zones[1]||b.tableAnchor==="pinned")return b;
    if(old&&old.tableAnchor!==b.tableAnchor)return b;
    if(old&&old.placement===b.placement&&old.y===b.y&&old.page===b.page)return b;
    const moved={...b,page:pageNo+1,tableAnchor:"",tableOffset:0};
    return attachBelow(moved,d.top+b.y,pageNo+1,ends)
  });
  change({...d,...x,blocks})
 }
 function update(x:Partial<Block>,target=ids){
  patch({blocks:d.blocks.map((b:Block)=>target.includes(b.id)&&(!b.locked||"locked" in x||"hidden" in x)?{...b,...x}:b)})
 }
 function nav(name:Tab,part=""){
  setReceiptSelection(null);
  setMode("");setSectionName(part==="الحفظ"?"إدارة القالب":part);focusGroup("");setPanel("detail");main(name);section(part||tabs[name][0]);expand(true);view(false);
  multiple(false);
 }
 function choose(b:Block,columnIndex?:number,rowIndex?:number){
  setReceiptSelection(null);
  if(d.sections&&zone)setZone(areaOf(b));
  setMode("");if(b.id!==ids[0]||!isTable||!contextual)setSectionName("");
  setScope(rowIndex===undefined?"جدول":"خلية");
  setExtent(null);focusGroup("");pickCol(columnIndex??0);setRow(rowIndex??0);
  const groupIds=b.group?d.blocks.filter(x=>x.group===b.group).map(x=>x.id):[b.id];
  const next=multi?(ids.includes(b.id)?ids.filter(id=>!groupIds.includes(id)):[...groupIds,...ids]):groupIds;
  select(next);expand(true);setTool(b.id===ids[0]&&isTable&&contextual?context:"");
  setPanel(next.length?"context":"detail")
 }
 function chooseAfterInsert(b:Block){
  setReceiptSelection(null);
  setMode("");setSectionName("");setScope("جدول");setExtent(null);focusGroup("");select([b.id]);setRow(0);setTool(b.type==="custom"?"تخطيط الجدول":"");setPanel("context");expand(true)
 }
 const supportsReceiptTotals=["sales","openAccount","sheets","statement","pos"].includes(kind);
 function editTotals(b:Block,insert=false){
   const totals={...b,receiptTotals:true};
   const blocks=insert?[...d.blocks,totals]:d.blocks.map(a=>a.id===b.id?totals:a);
   const settlementDesign=d.settlementDesign||defaultReceiptDesign({...d,settlementFields:
     d.settlementFields===preset("sales","فارغ").settlementFields?"المتبقي قبل التسديد|المسدّد|المتبقي بعد التسديد":d.settlementFields});
   const next={blocks,settlementDesign,settlementFields:settlementDesign.fields.map(f=>f.key).join("|")};
   patch(next);
   openReceiptEditor({part:"background",instance:"totals-"+b.id+"-1"},true);
   try{
     const pages=plan({...d,...next},doc,settings).pages;
     const page=pages.findIndex(p=>p.boxes.some(q=>q.b.id===b.id));
     if(page>=0)flip(page);
   }catch{/* The preview shows validation errors. */}
 }
 function add(type:ElementKind,text="",extra:Partial<Block>={}){
  const b=insertInto(place(d,paper,pageNo,{...block(type,text),...(["text","field"].includes(type)?{w:65,hideBlank:type!=="field"}:{}),...extra}));const blocks=[...d.blocks,b];
  if(type==="totals"&&supportsReceiptTotals){
    const existing=d.blocks.find(a=>a.type==="totals"&&a.receiptTotals&&!a.hidden&&!a.locked);
    editTotals(existing??b,!existing);return;
  }
  patch({blocks});multiple(false);chooseAfterInsert(b);pickCol(0);
  requestAnimationFrame(()=>area.current?.querySelector?.(".ps-picked,[data-grid-grip]")?.scrollIntoView({block:"nearest",inline:"nearest"}));
  if(b.placement==="free"){flip(pageNo);return}
  try{const p=plan({...d,blocks},doc,settings).pages;const at=p.findIndex(q=>q.boxes.some(r=>r.b.id===b.id));flip(at<0?p.length-1:at)}catch{}
 }
 function replace(next:Design,meta:PrintTemplate){
  const action=()=>{setZone(null);change(next);setT(meta);flip(0);select([]);multiple(false);nav("ملف","الحفظ")};
  if(dirty)ask({msg:"استبدال التصميم الحالي؟ يمكنك التراجع عن تغييرات الورقة.",fn:action});else action()
 }
 async function run(f:()=>Promise<unknown>){if(busy)return;lock(true);status("");try{await f()}catch(e){status(e instanceof Error?e.message:String(e))}finally{lock(false)}}
 async function commit(asCopy=false){
  const name=t.name.trim();if(!name)throw Error("أدخل اسم القالب من ملف ← الحفظ");
  if(!result.pages.length)throw Error(result.warnings[0]||"راجع أبعاد الورقة");
  const existing=saved.find(x=>x.id===t.id);
  const item:PrintTemplate={...t,name,id:asCopy?uid():t.id||uid(),documentKind:kind,design:d,isDefault:!asCopy&&!!t.isDefault,...(asCopy&&(kind==="salesReturns"||kind==="invoiceMovements")?{builtinKey:undefined}:{})};
  const estimate=savePrintDesign(saved,item);
  const bytes=new Blob([JSON.stringify({...settings,documentTemplates:{...settings.documentTemplates,print:estimate}})]).size;
  const limit=Math.min(695000,849000-bytes+new Blob([JSON.stringify(d)]).size);
  const compact=await compactPictures(d,limit);
  item.design=parseDesign(JSON.stringify(compact));
  const next=savePrintDesign(saved,item);
  if(next.length>30||new Blob([JSON.stringify({...settings,documentTemplates:{...settings.documentTemplates,print:next}})]).size>850000)throw Error("قلّل حجم الصور أو عدد القوالب قبل الحفظ");
  const state=await save(next);
  const old=existing?.design&& !asCopy?[{name:existing.name,at:new Date().toLocaleString("ar-IQ"),design:existing.design},...versions].slice(0,6):versions;
  if(compact!==d)set(compact);
  setT(item);mark(false);setDraft(null);localStorage.removeItem(key+":draft");status(state==="pending"?"حُفظ محلياً والمزامنة معلّقة":"تم حفظ "+name);
  if(local(":history",JSON.stringify(old)))history(old)
 }
 const print=(mode:Output,test=false)=>run(()=>output(d,test?(kind==="salesReturns"?returnSample():kind==="invoiceMovements"?movementSample():kind==="openAccount"?openAccountSample():sample()):doc,settings,mode,range,copies));
 const button=(label:string,fn:()=>unknown,active=false,disabled=false)=><button key={label} disabled={disabled||busy} type="button" className={active?"ps-on":""} onClick={()=>void fn()}><Glyph name={label}/>{label}</button>;
 const toggle=(label:string,v:boolean,fn:(b:boolean)=>void)=><label key={label}><input type="checkbox" checked={!!v} onChange={e=>fn(e.target.checked)}/>{label}</label>;
 const movementSummaryControls=(a:Block)=>{
  const order=orderedMovementSummaryFields(a.summaryOrder);
  const visible=a.only?a.only.split("|"):movementSummaryFields;
  return <div className="ps-movement-summary-options"><div className="ps-movement-summary-actions">{list("النمط",a.layout,["عمودي","أفقي"],layout=>update({layout},[a.id]))}
   {button("إظهار الكل",()=>update({only:""},[a.id]))}{button("إخفاء الكل",()=>update({only:"—"},[a.id]))}
   {button("استعادة الترتيب",()=>update({summaryOrder:""},[a.id]),false,!a.summaryOrder)}</div>
   <div className="ps-movement-summary-hint">رتّب الإجماليات بالأعلى والأسفل، وأخفِ أي قيمة بدون فقدان ترتيبها.</div>
   <div className="ps-movement-summary-grid">
   {order.map((k,i)=><div key={k} className="ps-movement-summary-row">
     {toggle(k,visible.includes(k),v=>update({only:(v?[...new Set([...visible.filter(x=>x!=="—"),k])]:visible.filter(x=>x!==k)).join("|")||"—"},[a.id]))}
     <span className="ps-summary-order-buttons">
       <button type="button" aria-label={"نقل "+k+" للأعلى"} title="نقل للأعلى" disabled={i===0||busy} onClick={()=>update({summaryOrder:moveMovementSummaryField(a.summaryOrder,k,-1)},[a.id])}>↑</button>
       <button type="button" aria-label={"نقل "+k+" للأسفل"} title="نقل للأسفل" disabled={i===order.length-1||busy} onClick={()=>update({summaryOrder:moveMovementSummaryField(a.summaryOrder,k,1)},[a.id])}>↓</button>
     </span>
   </div>)}
   </div></div>;
 };


 const list=(label:string,v:string,items:string[],fn:(s:string)=>void)=><label key={label}>{label}<select aria-label={label} value={v} onChange={e=>fn(e.target.value)}>{items.map(x=><option key={x} value={x}>{x||"تلقائي"}</option>)}</select></label>;
 const input=(label:string,v:string,fn:(s:string)=>void)=><label key={label}>{label}<input value={v} onChange={e=>fn(e.target.value)}/></label>;
 const num=(label:string,v:number,fn:(n:number)=>void,min=0,max=500,step=.5)=><label key={label}>{label}<NumberTool v={v} min={min} max={max} step={step} fn={fn}/></label>;
 const color=(label:string,v:string,fn:(s:string)=>void,defaultColor="")=>
  <LedgerColorPicker label={label} value={v} defaultColor={defaultColor}
   gradients={/التعبئة|خلفية|الخلفية|لون الصفحة|لون الصفوف|الرأس|لون الرأس/.test(label)&&label!=="نص الرأس"}
   textColors={/الخط|النص|نص الرأس|لون العمود/.test(label)} onChange={fn}
   preview={v=>{if(v===null){tryTint(null);return}samplingColor.current=true;try{fn(v)}finally{samplingColor.current=false}}}/>;
 const upload=(label:string,fn:(s:string)=>void,json=false)=><label key={label} className="ps-file"><Glyph name={label}/>{label}<input type="file" accept={json?".json":"image/*"} onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void run(async()=>{if(json&&f.size>8000000)throw Error("حجم الملف كبير");fn(json?await f.text():await readImage(f))})}}/></label>;
 const factor=({mm:1,cm:10,inch:25.4,px:25.4/96} as Record<string,number>)[unit];
 const dim=(label:string,k:keyof Design,min=0,max=100)=>num(label+" "+unit,Number(d[k])/factor,n=>patch({[k]:n*factor}),min/factor,max/factor,1/factor);
 const dp=(label:string,k:keyof Design)=>toggle(label,!!d[k],v=>patch({[k]:v}));
 const dc=(label:string,k:keyof Design)=>color(label,String(d[k]||""),v=>patch({[k]:v}),String(preset(kind)[k]||""));
 const bn=(label:string,k:keyof Block,min=0,max=100,step=.5)=>num(label,Number(selected?.[k]||0),v=>update({[k]:v}),min,max,step);
 const bc=(label:string,k:keyof Block)=>color(label,String(selected?.[k]||""),v=>update({[k]:v}),String(block("text")[k]||""));
 const bp=(label:string,k:keyof Block)=>toggle(label,!!selected?.[k],v=>update({[k]:v}));
 const fields=(names:string[])=>names.map(k=>button(k,()=>add("field",k,{prefix:k+" — "}),false,!(k in data)));
 const insert=(type:ElementKind,name=kinds[type],text="",opts:Partial<Block>={})=>button(name,()=>add(type,text,opts));
 const position=selected&&<>
   {bn("العرض %","w",1)}{bn("الإزاحة من اليسار","x",-inside,inside)}
   {!isTable&&<>{bn("الارتفاع","h",1,500)}{bn("الدوران","angle",-180,180)}
   <select value={selected.placement} onChange={e=>update({placement:e.target.value})}><option value="free">حر</option><option value="flow">متدفق</option><option value="fixed">ثابت من الأعلى</option><option value="footer">ثابت من الأسفل</option></select>
   {selected.placement!=="flow"&&<>{bn("الإزاحة الرأسية","y",-50,paperH)}{list("الظهور",selected.repeat,["الأولى","الكل","الأخيرة","محددة"],repeat=>update({repeat}))}{selected.repeat==="محددة"&&bn("صفحة","page",1,250,1)}</>}</>}
   {bn("مسافة بعده","gap")}</>;
 const fieldEdit=selected&&ids.length===1&&["text","field","qr","barcode"].includes(selected.type)&&<>
   {selected.type==="text"?<label>المحتوى<textarea value={selected.text} onChange={e=>update({text:e.target.value})}/></label>:input(selected.type==="field"?"اسم الحقل":"المحتوى",selected.text,text=>update({text}))}
   {input("قبل",selected.prefix,prefix=>update({prefix}))}{input("بعد",selected.suffix,suffix=>update({suffix}))}
   {list("إدراج قيمة","",["",...Object.keys(data)],v=>v&&update({text:selected.type==="field"?v:selected.text+"{{"+v+"}}"}))}
 </>;
 const formatting=selected&&<>{<InvoiceFontPicker title="نوع الخط" value={selected.font} change={font=>update({font})}/>}{bn("حجم الخط","size",4,100)}{bc("لون الخط","color")}{bp("عريض","bold")}{bp("مائل","italic")}{bp("تسطير","underline")}{bp("شطب","strike")}</>;
 const looks=<>{bc("الخلفية","bg")}{bc("الحدود","stroke")}{bn("السماكة","line",.05,5,.1)}{bn("الزوايا","radius")}{bn("الشفافية","opacity",0,1,.05)}{bp("ظل","shadow")}{selected?.shadow&&bc("لون الظل","shadowColor")}{button("شفاف",()=>update({bg:"",stroke:"",heading:false}))}</>;
 const align=selected&&<>{["يمين","وسط","يسار"].map((k,i)=>button(k,()=>update({align:["right","center","left"][i]})))}{list("الاتجاه",selected.dir,["rtl","ltr"],dir=>update({dir}))}<select value={selected.vertical} onChange={e=>update({vertical:e.target.value})}><option value="top">أعلى</option><option value="middle">وسط</option><option value="bottom">أسفل</option></select></>;
 const need=<>{button("اختيار عنصر من القائمة",()=>nav("الترتيب والطبقات"))}{button("إضافة عنصر جديد",()=>nav("إدراج"))}</>;
 function reorder(offset:number){
  if(!selected||selected.locked)return;
  const arr=[...d.blocks],i=arr.indexOf(selected);arr.splice(i,1);arr.splice(limit(i+offset,0,arr.length),0,selected);patch({blocks:arr})
 }
 const layerTools=<>{button("تقديم",()=>reorder(1))}{button("تأخير",()=>reorder(-1))}{button("للمقدمة",()=>reorder(999))}{button("للخلف",()=>reorder(-999))}</>;
 function toggleExtraColumn(a:Block,k:string,v:boolean){
  const active=a.only.split("|").filter(Boolean);
  const mapped=invoiceColumns(d.invoiceSchema,doc);
  const before=source(a,mapped).headers,only=(v?[...new Set([...active,k])]:active.filter(n=>n!==k)).join("|");
  const after=source({...a,only},mapped).headers;
  const cols=Object.fromEntries(after.map((label,j)=>[j,a.columns[before.indexOf(label)]||column()]));
  const styles:Block["styles"]={};
  for(const [key,v] of Object.entries(a.styles||{})){
   if(key.startsWith("row:")){styles[key]=v;continue}
   const parts=key.split(":"),index=after.indexOf(before[Number(parts.pop())]);
   if(index>=0)styles[parts.join(":")+":"+index]=v
  }
  pickCol(Math.max(0,after.indexOf(k)));update({only,columns:cols,styles},[a.id]);
 }
 function tableTools(sub:string){
   if((!selected||!isTable)&&sub!=="إنشاء الجدول")return <><span>اختر الجدول الذي تريد تعديله</span>{d.blocks.filter(a=>tables.includes(a.type)).map((a,i)=>button(kinds[a.type]+" "+(i+1),()=>{select([a.id]);pickCol(0);locate(a)}))}{button("إضافة جدول",()=>nav("الجداول"))}</>;
   if(!selected||!isTable||sub==="إنشاء الجدول")return <>{insert("table")}{insert("custom","جدول مخصص","البيان|القيمة\nنص|100")}{insert("payments")}{insert("plan")}{insert("totals")}</>;
   const a=selected,src=source(a,invoiceColumns(d.invoiceSchema,doc)),idx=Math.min(col,Math.max(0,src.headers.length-1));
   const columnData={...column(),...a.columns[idx]};
   const changeCol=(x:Partial<typeof columnData>)=>update({columns:{...a.columns,[idx]:{...columnData,...x}}},[a.id]);
   const picker=<select aria-label="العمود" value={idx} onChange={e=>{pickCol(+e.target.value);setExtent(null);setScope("عمود")}}>{src.headers.map((v,i)=><option key={i} value={i}>{v}</option>)}</select>;
   const order=src.headers.map((_,i)=>i).sort((i,j)=>{const rank=(k:number)=>a.columns[k]?.order>=0?a.columns[k].order:k;return rank(i)-rank(j)});
   const moveColumn=(delta:number)=>{
     const at=order.indexOf(idx);if(at<0||!order.includes(at+delta))return;
     order.splice(at,1);order.splice(at+delta,0,idx);
     update({columns:Object.fromEntries(order.map((k,order)=>[k,{...column(),...a.columns[k],order}]))})
   };
   const extras=a.type==="table"&&["التسلسل",...(doc.extra?.headers||[])].map(k=>{
     const active=a.only.split("|").filter(Boolean);
     return toggle(k,active.includes(k),v=>toggleExtraColumn(a,k,v))
   });
   const custom=a.type==="custom"&&<label>افصل الأعمدة بـ | والصفوف بسطر جديد<textarea value={a.text} onChange={e=>update({text:e.target.value})}/></label>;
   switch(sub){
    case "الأعمدة":case "ربط البيانات":return <>{picker}<InvoiceFontPicker title="خط العمود" value={a.styles?.["col:"+idx]?.font} change={font=>update({styles:{...a.styles,["col:"+idx]:{...cellStyle(),...a.styles?.["col:"+idx],font}}})}/>{input("العنوان",columnData.label,v=>changeCol({label:v}))}{button("تحريك يمين",()=>moveColumn(-1),false,order.indexOf(idx)<=0)}{button("تحريك يسار",()=>moveColumn(1),false,order.indexOf(idx)>=order.length-1)}{extras}{num("العرض النسبي",columnData.width,v=>changeCol({width:v}),.1,30,.1)}{toggle("إخفاء",columnData.hidden,v=>changeCol({hidden:v}))}{custom}</>;
    case "الصفوف":return <>{bn("الارتفاع","row",2)}{bn("أقل عدد","minimum",0,200,1)}{custom}</>;
    case "الخلايا":return <>{picker}{bn("الحشو","pad",0,12)}{list("محاذاة",columnData.align,["right","center","left"],align=>changeCol({align}))}{custom}{custom&&input("دمج (صف، عمود، عرض، ارتفاع)",a.merge,v=>update({merge:v}))}</>;
    case "رأس الجدول":return <><InvoiceFontPicker title="خط العناوين" value={a.styles?.["row:-1"]?.font} change={font=>update({styles:{...a.styles,"row:-1":{...cellStyle(),...a.styles?.["row:-1"],font}}})}/>{bp("إظهار الرأس","header")}{bc("لون الرأس","headColor")}{bc("نص الرأس","headTextColor")}{bn("الارتفاع","headerHeight",2)}{bp("تكرار","repeatHeader")}</>;
    case "حدود الجدول":return borderPicker(a);
    case "ألوان الجدول":return <>{bp("صفوف متناوبة","stripes")}{bc("لون الصفوف","stripeColor")}{bc("الرأس","headColor")}{picker}{color("خلفية العمود",columnData.fill,fill=>changeCol({fill}))}</>;
    case "تمدد الجدول":return <>{bp("التفاف النص","wrap")}{bn("ارتفاع الصف","row",1)}{position}</>;
    case "تعدد الصفحات":return <>{bp("تكرار العناوين","repeatHeader")}{dp("ترحيل مجموع العمود الأخير","carry")}</>;
    default:return <>{picker}{color("لون العمود",columnData.color,color=>changeCol({color}))}{num("خط العمود، 0 تلقائي",columnData.size,size=>changeCol({size}),0,50,1)}{toggle("عريض",columnData.bold,bold=>changeCol({bold}))}{custom}{formatting}</>
   }
 }
 const picker=<><input placeholder="بحث في المستندات" value={filter} onChange={e=>search(e.target.value)}/>
 <select value={docKey} onChange={e=>{pickDoc(e.target.value);flip(0)}}>
   <option value="multi">مثال · 300 بند</option><option value="demo">مثال · 3 بنود</option><option value="one">مثال · بند</option><option value="long">مثال · 100 بند</option>
   {documents.filter(r=>r.id===docKey||r.label.includes(filter)).map(r=><option key={r.id} value={r.id}>{r.label}</option>)}</select></>;
 const meta=(x:Partial<PrintTemplate>)=>{setT({...t,...x});mark(true)};
 function placementControls(){
  const {payment,totals}=placement(d);
  function choose(paymentPlacement:string,totalsPlacement:string){
   const inline=paymentPlacement===paymentPlacements[0]||paymentPlacement===paymentPlacements[1]||totalsPlacement.startsWith("عند");
   if(inline&&!d.blocks.some(b=>b.type==="table"&&!b.hidden&&areaOf(b)===zones[1])){
    status("أدرج جدول البنود أولاً");return;
   }
   patch({paymentPlacement,totalsPlacement,settlementDisplay:inline,settlementRepeat:"بعد كل تسديد",
     ...(inline&&!d.settlementDesign?{settlementDesign:defaultReceiptDesign({...d,settlementFields:
       d.settlementFields===preset("sales","فارغ").settlementFields?"المتبقي قبل التسديد|المسدّد|المتبقي بعد التسديد":d.settlementFields})}:{})});
   if(!inline&&!d.blocks.some(b=>b.receiptTotals))setReceiptSelection(null);
  }
  return <>
   {list("مكان التسديدات",d.paymentPlacement||"",["",...paymentPlacements],v=>v?choose(v,totals):patch({paymentPlacement:"",totalsPlacement:""}))}
   {list("مكان الإجماليات",d.totalsPlacement||"",["",...totalsPlacements],v=>v?choose(payment,v):patch({paymentPlacement:"",totalsPlacement:""}))}
  </>;
 }
 const defaults=toggle("الافتراضي لهذا النوع",!!t.isDefault,isDefault=>meta({isDefault}));
 const logo=d.blocks.find(b=>b.type==="logo"&&(!d.sections||areaOf(b)===(zone||zones[1])));
 function putLogo(src:string){
  multiple(false);
  if(logo){
   if(logo.locked){select([logo.id]);nav("الترتيب والطبقات","قفل وإخفاء");status("افتح قفل الشعار أولاً");return}
   update({src,hidden:false},[logo.id]);select([logo.id])
  }else{
   add("logo","",{src,h:20,w:35,align:"center"});return
  }
  flip(Math.max(0,result.pages.findIndex(q=>q.boxes.some(v=>v.b.id===logo.id))));setTool("");setPanel("context");
  requestAnimationFrame(()=>area.current?.scrollTo?.(0,0))
 }
 const logoUpload=upload(logo?.src||logo&&settings.logoUrl?"تبديل الشعار":"رفع الشعار",putLogo);
 const imageTools=<>{logoUpload}{(["image","signature","stamp"] as const).map(k=>upload("رفع "+kinds[k],src=>add(k,"",{src,h:25,w:35})))}
   {selected&&["logo","image","signature","stamp"].includes(selected.type)&&<>{upload("استبدال الصورة",src=>update({src}))}{list("تخطيط",selected.fit,["احتواء","تمديد","تكرار"],fit=>update({fit}))}{position}{bn("الشفافية","opacity",0,1,.05)}</>}</>;
 const flow=<>{position}{selected&&<>{bp("التفاف النص","wrap")}{bn("المسافة بين الأسطر","spacing",.9,4,.1)}</>}</>;
 function applyColor(v:string,ink=false){
  patch({accent:v,ink,blocks:d.blocks.map(a=>({...a,color:a.color===d.accent?v:a.color,headColor:a.headColor===d.accent?v:a.headColor}))})
 }
 const controls=(tab:Tab,sub:string)=>{
 const n=tabNames.indexOf(tab),i=tabs[tab as Tab].indexOf(sub);
 if(n===0){
   if(i===0&&(kind==="salesReturns"||kind==="invoiceMovements"))return <>{button("فارغ",()=>replace(enableZones(preset(kind,"فارغ")),{...defaultPrintTemplate,name:"تصميم فارغ",documentKind:kind}))}{(kind==="invoiceMovements"?movementPresets:returnPresets).map(p=>button(p.name,()=>{const t=(kind==="invoiceMovements"?readyMovementTemplate:readyReturnTemplate)(p.id);replace(t.design!,t)}))}</>;
   if(i===0)return <>{["فارغ",...Object.keys(palettes),"حراري 58","حراري 80"].map(name=>button(name,()=>replace(enableZones(preset(kind,name)),{...defaultPrintTemplate,name:"تصميم "+name})))}</>;
   if(i===1)return <>{saved.filter(x=>x.documentKind===kind||(kind!=="salesReturns"&&kind!=="invoiceMovements"&&!x.documentKind)).map(x=>button(x.name,()=>replace(templateDesign(x,kind),x),x.id===t.id))}{!saved.length&&"لا توجد قوالب محفوظة"}</>;
   if(i===4)return <>{draft&&button("استعادة المسودة",()=>{const r=JSON.parse(draft);replace(r.design,r.t)})}{versions.map((v:any)=>button(v.name+" · "+v.at,()=>replace(v.design,{...defaultPrintTemplate,name:v.name+" مستعاد"})))}{!draft&&!versions.length&&"تظهر النسخ السابقة هنا بعد تعديل قالب محفوظ"}</>;
   if(i===5)return <>{button("تصدير JSON",()=>download(new Blob([JSON.stringify(d)],{type:"application/json"}),"master-template.json"))}{upload("استيراد JSON",raw=>replace(parseDesign(raw),{...defaultPrintTemplate,name:"تصميم مستورد"}),true)}</>;
   return <>{input("اسم التصميم",t.name,name=>meta({name}))}{defaults}{button("حفظ",()=>run(()=>commit()))}{button("حفظ نسخة",()=>run(()=>commit(true)))}
   {button("حفظ مسودة",()=>{const raw=JSON.stringify({t:{...t,design:undefined},design:d});if(local(":draft",raw)){setDraft(raw);status("حُفظت مسودة محلية")}})}
   {i===3&&<>{toggle("مفضلة",!!t.favorite,favorite=>meta({favorite}))}{toggle("أرشفة",!!t.archived,archived=>meta({archived,isDefault:false}))}
   {t.id&&button("حذف القالب",()=>ask({msg:"حذف التصميم المحفوظ؟",fn:()=>run(async()=>{await save(saved.filter(x=>x.id!==t.id));close()})}))}</>}</>
 }
 if(n===1){
   if(i===0)return list("الورقة",d.paper,[...Object.keys(papers),"مخصص"],v=>change(resize(d,v)));
   if(i===1)return <>{list("الوحدة",unit,["mm","cm","inch","px"],measure)}{dim("العرض","width",40,500)}{dim("الارتفاع","height",40,1500)}{dp("ارتفاع حراري تلقائي","auto")}</>;
   if(i===2)return <>{button("عمودي",()=>patch({landscape:false}),!d.landscape)}{button("أفقي",()=>patch({landscape:true}),d.landscape)}</>;
   if(i===3)return <>{dim("يمين","right")}{dim("يسار","left")}{dim("أعلى","top")}{dim("أسفل","bottom")}{button("توحيد",()=>patch({left:d.right,top:d.right,bottom:d.right}))}</>;
   if(i===4)return <>{dim("مساحة الرأس","head")}{dim("مساحة التذييل","footer")}{selected&&bn("فاصل العنصر","gap")}</>;
   if(i===5)return <>{insert("break")}{button("تكرار محتوى الصفحة",()=>patch({blocks:[...d.blocks,block("break"),...d.blocks.filter((b:Block)=>paper?.boxes.some(r=>r.b.id===b.id)).map(clone)]}))}{button("إزالة آخر فاصل",()=>{const a=d.blocks.map((x:Block)=>x.type).lastIndexOf("break");if(a>=0)patch({blocks:d.blocks.filter((_:Block,j:number)=>j!==a)})})}</>;
   if(i===6)return <>{toggle("المنطقة الآمنة",safe,guide)}{toggle("المسطرة",ruler,rule)}</>;
   return <>{dp("ترقيم الصفحات","pageNumbers")}{dc("لون الترقيم","numberColor")}{dp("ترحيل المجموع","carry")}{dim("مساحة الرأس","head")}{dim("مساحة التذييل","footer")}</>
 }
 if(n===2){
   if(i===5)return <>{color("لون الصفحة",d.gradient&&!d.background.includes("gradient")?`linear-gradient(135deg, ${d.background}, ${d.gradient})`:d.background,background=>patch({background,gradient:""}),"#ffffff")}{upload("صورة الورقة",picture=>patch({picture}))}{list("الوضع",d.pictureFit,["تمديد","احتواء","تكرار"],pictureFit=>patch({pictureFit}))}{num("الشفافية",d.pictureAlpha,v=>patch({pictureAlpha:v}),0,1,.05)}{dp("الأولى فقط","firstBg")}{dp("توفير الحبر","ink")}{button("مسح الخلفية",()=>patch({picture:"",gradient:"",background:"#ffffff"}))}</>;
   if(i===6)return <>{dc("لون العلامة","waterColor")}{input("النص",d.watermark,v=>patch({watermark:v,waterImage:""}))}{upload("صورة العلامة",waterImage=>patch({waterImage}))}{num("الدوران",d.waterAngle,v=>patch({waterAngle:v}),-180,180)}{num("الشفافية",d.waterOpacity,v=>patch({waterOpacity:v}),0,1,.01)}{num("الحجم",d.waterSize,v=>patch({waterSize:v}),4,150)}{dp("فوق المحتوى","waterFront")}{button("مسح العلامة",()=>patch({waterImage:"",watermark:""}))}</>;
   if(i===3)return ["يمين","يسار","أعلى","أسفل"].map(s=>toggle(s,d.sides.includes(s),v=>patch({sides:v?(d.sides+" "+s).trim():d.sides.split(" ").filter((a:string)=>a!==s).join(" ")})));
   return <>{list("الإطار",d.frame,["بدون","مفرد","مزدوج","ثلاثي","منقط","متقطع","مزخرف","زوايا"],frame=>patch({frame}))}{dc("اللون","frameColor")}{num("السماكة",d.thick,v=>patch({thick:v}),.05,6,.05)}{dim("بعده عن الحافة","edge")}{dim("الزوايا","radius")}{dim("فصل الخطوط","frameGap")}{num("الشفافية",d.frameOpacity,v=>patch({frameOpacity:v}),0,1,.05)}</>
 }
 if(n===3){
  if(i===0)return <>{insert("text","نص","اكتب هنا")}{insert("text","عنوان","عنوان المستند",{size:18,bold:true})}{insert("text","مربع نص","النص",{stroke:d.accent})}{fieldEdit}</>;
  if(i===1)return imageTools;
  if(i===2)return <>{insert("rect","مستطيل","",{w:40,h:22})}{insert("ellipse","دائرة","",{w:20/inside*100,h:20})}{insert("text","نجمة","★")}{selected&&looks}</>;
  if(i===3)return <>{insert("line","أفقي","",{h:2})}{insert("line","عمودي","",{w:15,h:3,angle:90})}{insert("arrow")}{selected&&looks}</>;
  if(i===4)return fields(Object.keys(data));
  if(i===5)return <>{insert("table")}{insert("custom","جدول","البيان|القيمة\nبند|100")}{insert("totals")}{insert("payments")}{insert("plan")}</>;
  if(i===6)return <>{insert("qr","رمز QR","{{الرقم}}",{h:30,w:40})}{insert("barcode","باركود Code 39","{{الرقم}}",{h:18})}{fieldEdit}</>;
  if(i===7)return fields(["التاريخ","الاستحقاق","تاريخ الطباعة","وقت الطباعة"]);
  return <>{imageTools}{insert("text","بصمة","البصمة",{h:22,stroke:d.accent,w:30})}{insert("break")}{dp("الصفحات","pageNumbers")}</>
 }
 if(n===4){
  if(i===4)return <>{dp("أرقام عربية","digits")}{dp("فاصل الآلاف","separator")}{num("الكسور العشرية",d.decimals,v=>patch({decimals:Math.floor(v)}),0,4,1)}</>;
  if(i===5)return <>{dp("العملة في الإجماليات","currency")}{dp("قبل المبلغ","currencyFirst")}</>;
  if(!selected)return need;
  if(i===2)return align;if(i===3)return <>{flow}{bn("حشو داخلي","pad")}</>;if(i===6)return looks;
  if(i===7)return <>{button("نسخ التنسيق",captureStyle)}{button("لصق",()=>update(style),false,!Object.keys(style).length)}{button("مسح",()=>update({font:"",color:"",bold:false,italic:false,underline:false,strike:false,bg:"",stroke:"",size:11,opacity:1}))}</>;
  return <>{fieldEdit}{formatting}</>
 }
 if(n===5){
   if(i===0)return <>{logoUpload}{!!settings.logoUrl&&button("شعار المؤسسة",()=>putLogo(""))}
    {logo&&button(logo.hidden?"إظهار الشعار":"إخفاء الشعار",()=>update({hidden:!logo.hidden},[logo.id]))}
    {logo&&button("تعديل الحجم والموقع",()=>{multiple(false);select([logo.id]);setPanel("context")})}
    {logo&&["يمين","وسط","يسار"].map((k,i)=>button(k,()=>update({align:["right","center","left"][i]},[logo.id]),logo.align===["right","center","left"][i]))}</>;
   if(i===5||i===6)return <>{dim("حجز مساحة الرأس","head")}{selected?<>{button("تثبيت كرأس متكرر",()=>update({placement:"fixed",repeat:"الكل"}))}{align}{position}</>:need}</>;
   return <>{fields([[],["المؤسسة","وصف النشاط"],["هاتف المؤسسة","عنوان المؤسسة"],[],["العنوان","الرقم"]][i])}{insert("text","نص "+sub,sub)}</>
 }
 if(n===6)return <>{fields([["الطرف","رقم العميل","هاتف العميل","عنوان العميل","الكفيل"],["الطرف","هاتف المورد","عنوان المورد"],["الرقم","التاريخ","الاستحقاق","العنوان"],["حالة السداد","طريقة الدفع","نوع البيع"],["الموظف"],["نقطة البيع","الفرع","المخزن"],Object.keys(data)][i])}{insert("text","نص مخصص",sub)}</>;
 if(n===7)return tableTools(sub);
 if(n===8){
   if(i===6&&kind==="invoiceMovements"){const a=selected?.type==="totals"?selected:d.blocks.find(b=>b.type==="totals"&&!b.hidden);return a?<>{movementSummaryControls(a)}{selected?.id===a.id&&position}</>:insert("totals","إدراج ملخص الإجماليات");}
   if(i===6)return <>{selected?.type!=="totals"&&insert("totals")}{selected?.type==="totals"&&<>{list("النمط",selected.layout,["عمودي","أفقي"],layout=>update({layout}))}{(doc.totals||[]).map(([k])=>toggle(k,!selected.only||selected.only.split("|").includes(k),v=>{const arr=selected.only?selected.only.split("|"):(doc.totals||[]).map(([s])=>s);update({only:v?[...arr,k].join("|"):arr.filter((s:string)=>s!==k).join("|")||"—"})}))}{position}</>}</>;
   if(i===7)return selected?<>{formatting}{looks}</>:need;
   return <>{i===0&&insert("totals")}{fields([moneyFields,["الخصم","قبل الخصم","الصافي"],["الضريبة","النقل","التوصيل"],["المسدّد","دفعة مقدمة","المتبقي"],["الرصيد السابق","الرصيد الكلي","المتبقي"],["تفقيط الإجمالي","تفقيط المتبقي"]][i])}{i===2&&insert("text","بيان إضافي","ملاحظات التوصيل")}{dp("إخفاء الأصفار","hideZero")}</>
 }
 if(n===9&&sub==="عرض التسديدات"){
  const mainTable=d.blocks.find(b=>b.type==="table"&&!b.hidden&&areaOf(b)===zones[1]);
  const hasTable=!!mainTable;
  return <>
   {placementControls()}
   {!d.paymentPlacement&&toggle("عرض التسديدات مع حركات الحساب",d.settlementDisplay,v=>{
     if(v&&!hasTable){status("أدرج جدول البنود أولاً");return}
     patch({settlementDisplay:v,...(v&&!d.settlementDesign?{settlementDesign:defaultReceiptDesign(d)}:{})});if(!v)setReceiptSelection(null)
   })}
   {d.settlementDisplay&&<>
    {mainTable&&!mainTable.locked&&doc.extra?.headers.includes("تاريخ الشراء")&&toggle("إظهار تاريخ المشتريات",mainTable.only.split("|").includes("تاريخ الشراء"),v=>toggleExtraColumn(mainTable,"تاريخ الشراء",v))}
    {button("تحرير تصميم التسديد",()=>openReceiptEditor())}
    {button("أنماط جاهزة",()=>showReceiptGallery(true))}
    {!d.settlementDesign&&list("نمط العرض",d.settlementLayout,["داخل الجدول","أفقي","عمودي"],settlementLayout=>patch({settlementLayout}))}
    {!d.paymentPlacement&&list("مكان العرض",d.settlementRepeat,["بعد كل تسديد","نهاية الكشف","بعد كل تسديد ونهاية الكشف"],settlementRepeat=>patch({settlementRepeat}))}
   </>}
   <small>تنسيق للطباعة والمعاينة فقط، لا يغيّر التسديدات أو الأرصدة.</small>
  </>
 }
 if(n===9&&sub==="بيانات التسديدات الظاهرة"){
  const active=d.settlementDesign?.fields.map(f=>f.key)||selectedSettlementFields(d.settlementFields);
  return d.settlementDisplay?<>
    {settlementFields.map(k=>toggle(k,active.includes(k),v=>{
      const next=v?[...active,k]:active.filter(x=>x!==k);
      if(!next.length){status("اختر معلومة واحدة على الأقل");return}
      if(d.settlementDesign)changeReceipt(toggleReceiptField(d.settlementDesign,k,v,d));else patch({settlementFields:next.join("|")})
    }))}
  </>:<small>فعّل عرض التسديدات أولاً.</small>
 }
 if(n===9&&sub==="تنسيق عرض التسديدات"){
  return d.settlementDisplay?d.settlementDesign?<>{button("أنماط جاهزة",()=>showReceiptGallery(true))}{button("تحرير تصميم التسديد",()=>openReceiptEditor())}<small>اضغط عنواناً أو قيمة في الورقة لتنسيقهما مباشرة.</small></>:<>
    {button("تحرير تصميم التسديد",()=>openReceiptEditor())}
    {dc("خلفية التسديد","settlementBg")}{dc("لون النص","settlementColor")}{dc("لون الحدود","settlementBorder")}
    {<InvoiceFontPicker title="خط التسديد" value={d.settlementFont} change={settlementFont=>patch({settlementFont})}/>}
    {num("حجم الخط",d.settlementSize,settlementSize=>patch({settlementSize}),6,30,1)}
    {num("استدارة الحدود",d.settlementRadius,settlementRadius=>patch({settlementRadius}),0,5,.5)}
    {num("المسافة",d.settlementGap,settlementGap=>patch({settlementGap}),0,6,.5)}
    {dp("غامق","settlementBold")}
  </>:<small>فعّل عرض التسديدات أولاً.</small>
 }
 if(n===9)return <>{i===0?insert("payments"):i<3?insert("plan"):fields(["حالة السداد","عدد الأقساط","المسدّد","المتبقي","الاستحقاق"])}{button("تخصيص الأعمدة",()=>{if(isTable){setPanel("context");setTool("تخطيط الجدول")}else status("حدّد الجدول من الورقة أولاً")})}{selected&&position}</>;
 if(n===10){
  if(i===2||i===3)return <>{imageTools}{["البائع","المشتري","المحاسب","المستلم"].map(v=>insert("text","توقيع "+v,"توقيع "+v+"  ................"))}</>;
  if(i===5)return <>{dp("رقم الصفحة من الإجمالي","pageNumbers")}{dim("ارتفاع التذييل","footer")}</>;
  if(i===6)return <>{selected&&button("أسفل الصفحة الأخيرة",()=>update({placement:"footer",repeat:"الأخيرة"}))}{position}{dim("مساحة التذييل","footer")}</>;
  return <>{fields(["ملاحظات","الشروط"])}{(settings.documentTemplates?.terms||[]).map(x=>insert("text",x.name,x.body))}{insert("text","نص ثابت","شكراً لتعاملكم معنا")}{fieldEdit}</>
 }
 if(n===11)return <>{Object.entries(palettes).map(([k,v])=>button(k,()=>applyColor(v,k==="اقتصادي"),v===d.accent))}
 {dc("لون الهوية","accent")}{<InvoiceFontPicker title="الخط العام" value={d.font} change={font=>patch({font})} inherit={false}/>}{dp("توفير الحبر","ink")}
 {button("توحيد الجداول",()=>patch({blocks:d.blocks.map((a:Block)=>tables.includes(a.type)?{...a,headColor:d.accent,stripes:true,rules:"أفقية"}:a)}))}
 {button("حفظ السمة محلياً",()=>{const v=JSON.stringify({font:d.font,accent:d.accent,frame:d.frame,background:d.background,ink:d.ink});if(local(":theme",v))setTheme(v)})}{theme&&button("تطبيق المحفوظة",()=>patch(JSON.parse(theme)))}</>;
 if(n===12){
   if(i===0)return <>{layerTools}{d.blocks.map((a:Block,j:number)=>button((j+1)+" "+kinds[a.type]+" "+a.text.slice(0,15),()=>{choose(a);const at=result.pages.findIndex(v=>v.boxes.some(q=>q.b.id===a.id));if(at>=0)flip(at)},ids.includes(a.id)))}</>;
   if(!selected)return need;
   if(i===1)return <>{position}{looks}{["barcode","qr"].includes(selected.type)&&fieldEdit}</>;
   if(i===2)return <>{toggle("تحديد متعدد",multi,multiple)}{button("تجميع",()=>{update({group:uid()});multiple(false)},false,ids.length<2)}{button("فك",()=>update({group:""}))}</>;
   if(i===3)return <>{align}{["يمين الورقة","منتصف الورقة","يسار الورقة"].map((k,j)=>button(k,()=>patch({blocks:d.blocks.map((a:Block)=>ids.includes(a.id)&&!a.locked?{...a,x:inside*(1-a.w/100)*(1-j/2)}:a)})))}</>;
   if(i===4)return <>{bn("مسافة متساوية بعد العناصر المحددة","gap")}{button("توزيع أفقياً",()=>{const w=100/ids.length;patch({blocks:d.blocks.map((a:Block)=>ids.includes(a.id)&&!a.locked?{...a,w,x:inside*ids.indexOf(a.id)/ids.length,y:selected.y,placement:"fixed"}:a)})})}</>;
   return <>{bp("قفل","locked")}{bp("إخفاء","hidden")}</>
 }
 if(n===13){
  if(i===0)return fields(Object.keys(data));
  if(i===6)return <><textarea placeholder={'<b style="color:#184b90">نص {{الطرف}}</b>'} value={textCode} onChange={e=>code(e.target.value)}/>
  {button("إدراج نص منسق آمن",()=>run(async()=>{
   const match=textCode.match(/^<(b|i|p|span)(?: style="((?:color:#[0-9a-fA-F]{6}|font-size:\d{1,2}pt|text-align:(?:right|left|center))(?:;[^"]*)?)")?>([^<>]*)<\/\1>$/);
   if(!match)throw Error("استخدم b أو i أو p أو span مع لون سداسي أو font-size بالنقاط أو text-align");
   const css=match[2]||"",size=Number(css.match(/font-size:(\d+)pt/)?.[1])||11;
   add("text",match[3],{bold:match[1]==="b",italic:match[1]==="i",color:css.match(/color:(#[a-fA-F0-9]{6})/)?.[1]||"",size:limit(size,4,90),align:css.match(/text-align:(left|right|center)/)?.[1]||"right"})
  }))}</>;
  if(i===2)return <>{dp("إخفاء الأصفار","hideZero")}{selected&&bp("إخفاء الحقل الفارغ","hideBlank")}</>;
  if(!selected)return need;
  return i===1?list("شرط الظهور",selected.condition,["دائماً","عند الخصم","عند وجود دين","عند السداد الكامل","عند التقسيط","عند وجود تسديد"],condition=>update({condition})):flow
 }
 if(n===14)return <>{picker}{toggle("شبكة ومحاذاة",snap,grid)}{toggle("مسطرة",ruler,rule)}{toggle("الهوامش",safe,guide)}
 {button("ملء الشاشة",()=>maximize(!full),full)}{button("ملاءمة العرض",()=>scale(100))}{button("ملاءمة الورقة",()=>scale(limit(100*(window.innerHeight*.55)*width/(paperH*(board.current?.clientWidth||350)),25,200)))}{button("معاينة",()=>view(true))}</>;
 return <>{picker}{num("النسخ",copies,copyCount,1,10,1)}{input("الصفحات 1-3,5",range,setRange)}{dp("رمادي","gray")}{defaults}
 {button("إعداد الطابعة والطباعة",()=>print("print"))}{button("اختبار",()=>print("print",true))}{button("PDF",()=>print("pdf"))}{button("PNG",()=>print("png"))}{button("مشاركة",()=>print("share"))}</>
 };
 const [motionUnit,setMotionUnit]=useState("mm"),[step,stepTo]=useState(1),[smart,setSmart]=useState(true);
 const [guides,showGuides]=useState<number[]>([]),[ghost,showGhost]=useState<Rect|null>(null);
 const suppress=useRef(false);
 const current=ids.filter(id=>d.blocks.some(a=>id===a.id&&!a.locked));
 const box=paper&&bounds(paper,current);
 function revealGroup(name:string){
   if(isTable)setTool("تخطيط الجدول");setMode("");setSectionName(name);
   const groups=board.current?.querySelectorAll<HTMLElement>(".ps-cluster");
   groups?.forEach(node=>{if(node.getAttribute("aria-label")===name)node.scrollIntoView({inline:"start",block:"nearest"})})
 }
 const fx=units(motionUnit,width),fy=units(motionUnit,paper?.height||paperH);
 function shift(dx:number,dy:number){
   if(!paper||!box)return;
   patch({blocks:translate(d,paper,current,dx,dy).blocks})
 }
 function changeSize(w:number,h:number){
  if(!paper||!box||!selected||selected.locked)return;
  if(isTable){
    update({w:limit(w*100/inside,1,100),row:limit(selected.row*h/box.h,1,100),headerHeight:limit(selected.headerHeight*h/box.h,1,100)});
  }else update(resizeBox(selected,box,d,w===box.w?"s":"e",w-box.w,h-box.h,paper.height))
 }
 const captureStyle=()=>copyStyle(Object.fromEntries(["size","font","color","bold","italic","underline","strike","bg","stroke","radius","align","opacity"].map(k=>[k,selected[k as keyof Block]])));
 const followTable=()=>{
     const ends=tableEnds(result.pages);
     const near=attachBelow(selected,box.y,pageNo+1,ends);
     const id=near.tableAnchor&&ends.has(near.tableAnchor)?near.tableAnchor:[...ends.keys()].pop();
     if(!id){status("أضف بنداً للجدول أولاً");return}
     update({placement:"free",tableAnchor:id,tableOffset:near===selected?2:near.tableOffset,y:box.y-d.top,page:pageNo+1,repeat:"محددة"})
    };
 const pinHere=()=>update({placement:"free",tableAnchor:"pinned",y:box.y-d.top,page:pageNo+1,repeat:"محددة"});
 const movement=box&&paper&&selected&&<>
  {group("تحريك",<>
    {button("→",()=>shift(step*fx,0))}{button("←",()=>shift(-step*fx,0))}
    {button("↑",()=>shift(0,-step*fy))}{button("↓",()=>shift(0,step*fy))}
    {num("الخطوة",step,stepTo,.01,500,.1)}
  </>)}
  {group("الموقع من أعلى اليسار",<>
   {list("الوحدة",motionUnit,["mm","cm","inch","px","%"],setMotionUnit)}
   {num("X",box.x/fx,n=>shift(n*fx-box.x,0),0,width/fx,.1)}
   {num("Y",box.y/fy,n=>shift(0,n*fy-box.y),0,paper.height/fy,.1)}
  </>)}
  {ids.length===1&&group("الحجم",<>
   {num("العرض",box.w/fx,n=>changeSize(n*fx,box.h),.01,inside/fx,.1)}
   {isTable?bn("ارتفاع الصف","row",1):<>{num("الارتفاع",box.h/fy,n=>changeSize(box.w,n*fy),.01,paperH/fy,.1)}
   {bp("حفظ التناسب","ratio")}{bn("الدوران °","angle",-180,180,1)}</>}
   {bn("الشفافية","opacity",0,1,.05)}
  </>)}
  {group("محاذاة مع الورقة",<>
   {button("يمين",()=>shift(width-box.x-box.w,0))}
   {button("وسط",()=>shift((width-box.w)/2-box.x,0))}
   {button("يسار",()=>shift(-box.x,0))}
   {button("أعلى",()=>shift(0,-box.y))}
   {button("توسيط",()=>shift(0,(paper.height-box.h)/2-box.y))}
   {button("أسفل",()=>shift(0,paper.height-box.h-box.y))}
  </>)}
  {group("الموضع والإرشادات",<>
   {ids.length===1&&list("المنطقة",areaOf(selected),[...zones],v=>{
    const next=enableZones(d);
    change({...next,blocks:next.blocks.map(a=>a.id===selected.id?{...a,zone:v,placement:"flow",y:0}:a)});
    setZone(v as Zone)
   })}
   {ids.length===1&&(!d.sections||areaOf(selected)===zones[1])&&<select aria-label="موضع العنصر" value={selected.placement} onChange={e=>{
     const placement=e.target.value;
     update({placement,y:placement==="footer"?paper.height-d.bottom-box.y-box.h:box.y-d.top,page:pageNo+1,repeat:"محددة"})
   }}>
    <option value="free">حر</option><option value="flow">متدفق</option><option value="fixed">ثابت</option>
    {!isTable&&<option value="footer">ثابت من الأسفل</option>}
   </select>}
   {ids.length===1&&areaOf(selected)===zones[1]&&selected.type!=="table"&&selected.type!=="break"&&d.blocks.some(b=>b.type==="table")&&<>
    {button("التحرك مع الجدول",followTable,!!selected.tableAnchor&&selected.tableAnchor!=="pinned")}
    {button("تثبيت في الصفحة",pinHere,selected.tableAnchor==="pinned")}
   </>}
   {toggle("محاذاة ذكية",smart,setSmart)}{toggle("التصاق بالشبكة",snap,grid)}
  </>)}
 </>;
 function drag(e:React.PointerEvent<HTMLButtonElement>,b:Block,handle="move",floating=false){
  if(!paper||(multi&&!floating)||b.locked||preview||!e.isPrimary||!ids.includes(b.id)||!box)return;
  e.stopPropagation();
  const el=e.currentTarget;
  const target=el.closest(".ps-paper")||area.current?.querySelector('[data-paper-page="'+(pageNo+1)+'"] .ps-paper');if(!target)return;
  const surface=target.getBoundingClientRect(),ratio=paper.width/surface.width;
  const cx=surface.left+(box.x+box.w/2)/ratio,cy=surface.top+(box.y+box.h/2)/ratio;
  const angle=(x:number,y:number)=>Math.atan2(y-cy,x-cx)*180/Math.PI;
  const startAngle=angle(e.clientX,e.clientY);
  let resultBlocks:Block[]|undefined;
  el.setPointerCapture(e.pointerId);
  el.onpointermove=ev=>{
    const dx=(ev.clientX-e.clientX)*ratio,dy=(ev.clientY-e.clientY)*ratio;
    if(Math.hypot(dx,dy)<ratio*3||hold.current===null&&suppress.current)return;
    cancelHold();
    if(handle==="move"){
     const r=translate(d,paper,current,dx,dy,snap?2:0,smart&&!snap?ratio*4:0);
     resultBlocks=r.blocks;showGuides(r.guides);
     const a=r.blocks.find(x=>x.id===b.id)!;
     const p=bounds(paper,[b.id])!;
     showGhost({...box,x:box.x+a.x-b.x,y:box.y+(a.placement==="footer"?(d.sections&&areaOf(a)===zones[2]?paper.height-d.bottom-numberSpace(d)-p.h-p.y:b.y)-a.y:a.placement==="flow"?0:d.top+a.y-p.y)})
    }else{
     const v=handle==="rotate"?{...b,angle:((Math.round(b.angle+angle(ev.clientX,ev.clientY)-startAngle)+540)%360)-180}:resizeBox(b,box,d,handle,dx,dy,paper.height);
     resultBlocks=d.blocks.map(a=>a.id===b.id?v:a);
     showGhost({x:d.left+v.x,y:v.placement==="footer"?paper.height-d.bottom-(d.sections?numberSpace(d):0)-v.y-v.h:d.top+v.y,w:inside*v.w/100,h:handle==="rotate"?box.h:v.h,angle:v.angle})
    }
  };
  function clear(){showGhost(null);showGuides([]);el.onpointermove=null;el.onpointercancel=null;el.onpointerup=null}
  el.onpointercancel=clear;
  el.onpointerup=()=>{
   clear();
   if(resultBlocks){
    suppress.current=true;setTimeout(()=>suppress.current=false,200);
    patch({blocks:resultBlocks})
   }
  }
 }
 const area=useRef<HTMLDivElement>(null),pinch=useRef(0);
 useEffect(()=>{if(result.pages.length===1)area.current?.scrollTo?.(0,0)},[docKey]);
 function touch(e:React.TouchEvent){if(e.touches.length!==2){pinch.current=0;return}
  const [a,b]=Array.from(e.touches) as Touch[],dist=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  if(pinch.current)scale(limit(zoom*dist/pinch.current,25,300));pinch.current=dist
 }
 function locate(a:Block){
   const at=result.pages.findIndex(v=>v.boxes.some(q=>q.b.id===a.id));
   if(at<0)return;
   flip(at);
   requestAnimationFrame(()=>area.current?.querySelector?.(".ps-picked,[data-grid-grip]")?.scrollIntoView({block:"center",inline:"nearest"}))
 }
 function layers(){return <div className="ps-stack">
    {!d.blocks.length&&button("إضافة أول عنصر",()=>nav("إدراج"))}
    {d.blocks.map((a,j)=><div key={a.id}>
      <button aria-pressed={ids.includes(a.id)} onClick={()=>{choose(a);locate(a)}}><small>{j+1}</small>{kinds[a.type]} <span>{a.text.replace(/[{}]/g," ").slice(0,32)}</span></button>
      <button aria-label={a.hidden?"إظهار":"إخفاء"} onClick={()=>update({hidden:!a.hidden},[a.id])}>{a.hidden?<EyeOff/>:<Eye/>}</button>
      <button aria-label={a.locked?"فتح القفل":"قفل"} onClick={()=>update({locked:!a.locked},[a.id])}>{a.locked?<Lock/>:<Unlock/>}</button>
    </div>)}</div>;
 }
 const [rows,setRows]=useState(3),[cols,setCols]=useState(3),[tableOpen,showTable]=useState(false);
 const [clipboard,copyBlocks]=useState<Block[]>([]);
 const picked=d.blocks.filter(a=>ids.includes(a.id));
 const contextTabs=isTable&&picked.length===1?["تصميم الجدول","تخطيط الجدول"]:picked.length===1&&selected&&["text","field"].includes(selected.type)?[...contexts(selected,1),"تنسيق مربع النص"]:contexts(selected,picked.length),context=contextTabs.includes(tool)?tool:contextTabs[0];
 const contextual=panel==="context"&&!!context;
 const activeTab=receiptSelection?"تنسيق التسديد":panel==="zones"?zone||zones[1]:contextual?context:panel==="all"?"":tab;
 const textOnly=picked.length>0&&picked.every(a=>a.type==="text"||a.type==="field");
 function paste(items:Block[]){
  if(!items.length)return;
  const occupied=paper?{...paper,boxes:[...paper.boxes]}:undefined;
  const groups=new Map<string,string>();
  const copies=items.map(a=>{
   const b={...clone(a),locked:false,hidden:false};
   if(a.group){if(!groups.has(a.group))groups.set(a.group,uid());b.group=groups.get(a.group)!}
   const v=insertInto(place(d,occupied,pageNo,b),occupied);
   if(occupied&&v.placement==="free")occupied.boxes.push({b:v,x:d.left+v.x,y:d.top+v.y,w:inside*v.w/100,h:v.h,lines:[]});
   return v
  });
  patch({blocks:[...d.blocks,...copies]});chooseAfterInsert(copies[0]);select(copies.map(a=>a.id));multiple(false);pickCol(0);flip(pageNo);
  requestAnimationFrame(()=>area.current?.querySelector?.(".ps-picked,[data-grid-grip]")?.scrollIntoView({block:"nearest",inline:"nearest"}))
 }
 useEffect(()=>{
  if(preview||busy||confirm)return;
  const editing=()=>document.activeElement?.closest("input,textarea,select,[contenteditable=true]");
  function copy(e:ClipboardEvent){
   if(editing()||!picked.length||!e.clipboardData||window.getSelection()?.toString())return;
   e.preventDefault();copyBlocks(picked);
   e.clipboardData.setData("text/plain",picked.map(b=>b.text||kinds[b.type]).join("\n"));
   e.clipboardData.setData("application/x-master-blocks",picked.map(b=>b.id).join(","));
   if(e.type==="cut"&&picked.every(b=>!b.locked)){patch({blocks:d.blocks.filter(b=>!ids.includes(b.id))});dismiss()}
  }
  function receive(e:ClipboardEvent){
   const data=e.clipboardData;if(!data||editing())return;
   const marker=data.getData("application/x-master-blocks");
   const image=Array.from(data.files).find(f=>f.type.startsWith("image/"));
   const text=data.getData("text/plain");
   if(marker&&marker===clipboard.map(b=>b.id).join(",")){e.preventDefault();paste(clipboard)}
   else if(image){e.preventDefault();void run(async()=>add("image","",{src:await readImage(image),w:35,h:25}))}
   else if(text){e.preventDefault();add("text",text)}
  }
  document.addEventListener("copy",copy);document.addEventListener("cut",copy);document.addEventListener("paste",receive);
  return ()=>{document.removeEventListener("copy",copy);document.removeEventListener("cut",copy);document.removeEventListener("paste",receive)}
 });
 function dismiss(){
  setReceiptSelection(null);
  write("");
  setMode("");setSectionName("");select([]);multiple(false);setTool("");setPanel("detail");focusGroup("");showTable(false)
 }
 const editing=group("التحرير",<>
   {button("نسخ",()=>copyBlocks(picked),false,!selected)}
   {button("لصق",()=>paste(clipboard),false,!clipboard.length)}
   {button("تكرار",()=>paste(picked),false,!selected)}
   {button("حذف",()=>{patch({blocks:d.blocks.filter(a=>!current.includes(a.id))});dismiss()},false,!current.length)}
 </>);
 const selection=group("التحديد",<>
  {toggle("تحديد متعدد",multi,multiple)}
  {selected&&button("إلغاء التحديد",dismiss)}
  {selected&&button(picked.some(a=>a.locked)?"فتح القفل":"قفل",()=>update({locked:!picked.some(a=>a.locked)}))}
  {selected&&button("إخفاء",()=>{update({hidden:true});dismiss()})}
 </>);
 const arrows=group("الترتيب",layerTools);
 const border=selected&&group("الإطار",<>
  {bc("اللون","stroke")}{bn("السماكة","line",.05,5,.1)}
  {list("النمط",selected.borderStyle||"متصل",["متصل","متقطع","منقط","مزدوج"],v=>update({borderStyle:v,stroke:selected.stroke||d.accent}))}
  {bn("الزوايا","radius")}{button("بلا إطار",()=>update({stroke:""}))}
  {["يمين","يسار","أعلى","أسفل"].map(side=>{
    const sides=(selected.edges??"يمين يسار أعلى أسفل").split(" ");
    return toggle(side,sides.includes(side),v=>update({edges:(v?[...sides,side]:sides.filter(x=>x!==side)).join(" ")||"بدون",stroke:selected.stroke||d.accent}))
  })}
 </>);
 const typography=selected&&textOnly&&<>
  {group("الخط",<>{<InvoiceFontPicker title="نوع الخط" value={selected.font} change={font=>update({font})}/>}{bn("الحجم","size",4,100,1)}
    {button("تكبير",()=>update({size:Math.min(100,selected.size+1)}))}
    {button("تصغير",()=>update({size:Math.max(4,selected.size-1)}))}</>)}
  {group("الألوان",<>{bc("لون النص","color")}{bc("التمييز","highlight")}{button("مسح التمييز",()=>update({highlight:""}))}</>)}
  {group("نمط الخط",<>{bp("عريض","bold")}{bp("مائل","italic")}{bp("تسطير","underline")}{bp("شطب","strike")}</>)}
  {ids.length>1&&border}
  {group("المحاذاة",<>{align}{button("ضبط",()=>update({align:"justify"}))}</>)}
  {ids.length===1&&group("المحتوى",fieldEdit)}
 </>;
 const customTable=<>{!tableOpen&&button("جدول مخصص",()=>showTable(true))}
  {tableOpen&&<>{num("الصفوف",rows,n=>setRows(Math.round(n)),1,100,1)}
   {num("الأعمدة",cols,n=>setCols(Math.round(n)),1,20,1)}
   {button("إنشاء الجدول",()=>{add("custom",Array.from({length:rows+1},(_,r)=>Array.from({length:cols},(_,c)=>r?"":"حقل "+(c+1)).join("|")).join("\n"));showTable(false)})}</>}
 </>;
 const images=<>{upload("صورة",src=>add("image","",{src,h:25,w:35}))}{upload("الشعار",putLogo)}
  {upload("توقيع",src=>add("signature","",{src,w:30,h:18}))}{upload("ختم",src=>add("stamp","",{src,w:25,h:20}))}</>;
 function insertTools(){
  return <>
   {group("الصور",images)}
   {group("المؤسسة",<>{controls("رأس المستند","الشعار")}{fields(["المؤسسة","وصف النشاط","عنوان المؤسسة","هاتف المؤسسة","الفرع"])}</>)}
   {group("الأطراف",fields(["الطرف","رقم العميل","هاتف العميل","عنوان العميل","هاتف المورد","عنوان المورد","الموظف","الكفيل"]))}
   {group("الفاتورة",fields(["العنوان","الرقم","التاريخ","الاستحقاق","نقطة البيع","المخزن","نوع البيع","طريقة الدفع"]))}
   {group("المالية",<>{fields(Array.from(new Set([...moneyFields,"الرصيد السابق","الرصيد الكلي","تفقيط الإجمالي","تفقيط المتبقي"])))}</>)}
   {group("التسديدات",<>{insert("payments")}{insert("plan")}{fields(["المسدّد","المتبقي","عدد الأقساط","حالة السداد"])}</>)}
   {group("رأس وتذييل",<>{controls("رأس المستند","تخطيط الرأس")}{controls("التذييل والتواقيع","موقع التذييل")}</>)}
   {group("شروط محفوظة",controls("التذييل والتواقيع","الشروط والأحكام"))}
   {group("الملاحظات",<>{insert("text","ملاحظات","ملاحظات")}{insert("text","الشروط","الشروط والأحكام")}{controls("التذييل والتواقيع","التواقيع")}</>)}
   {group("علامة مائية",controls("الإطارات والخلفيات","العلامة المائية"))}
   {group("متقدم",controls("الخصائص المتقدمة","HTML وCSS"))}
   {group("النصوص",<>{insert("text","نص","اكتب هنا")}{insert("text","عنوان","عنوان المستند",{bold:true,size:18})}{insert("text","مربع نص","النص",{stroke:d.accent})}</>)}
   {group("الجداول",<>{customTable}{insert("table")}{insert("totals")}{insert("payments")}{insert("plan")}</>)}
   {group("الأشكال",<>{insert("rect","مستطيل","",{w:35,h:18})}{insert("ellipse","دائرة","",{w:Math.min(100,2000/inside),h:20})}{insert("arrow")}{insert("text","نجمة","★")}</>)}
   {group("الخطوط",<>{insert("line","أفقي","",{h:3})}{insert("line","عمودي","",{w:12,h:3,angle:90})}
    {["متقطع","مزدوج"].map(borderStyle=>insert("line",borderStyle,"",{h:4,borderStyle}))}</>)}
   {group("الرموز",<>{insert("qr","رمز QR","{{الرقم}}",{w:35,h:25})}{insert("barcode","باركود","{{الرقم}}",{h:18})}
    {list("رمز","",["","★","✓","◆","☎","©","®","٪"],v=>v&&add("text",v))}</>)}
   {group("الحقول التلقائية",list("الحقل","",["",...Object.keys(data)],v=>v&&add("field",v,{prefix:v+" — "})))}
   {group("التاريخ والوقت",fields(["التاريخ","الاستحقاق","تاريخ الطباعة","وقت الطباعة"]))}
   {group("عناصر أخرى",<>{insert("text","بصمة","البصمة",{h:22,stroke:d.accent,w:30})}{insert("break")}{dp("ترقيم الصفحات","pageNumbers")}{dc("لون الترقيم","numberColor")}</>)}
  </>
 }
 const [scope,setScope]=useState("خلية"),[extent,setExtent]=useState<Region|null>(null);
 const [measureHint,showMeasure]=useState("");
 const [mode,setMode]=useState(""),[mesh,setMesh]=useState(false);
 const [pen,setPen]=useState<Stroke>({size:.3,color:"#334155",style:"متصل"});
 const [savedStyle,setSavedStyle]=useState<Partial<Block>|null>(()=>{try{return JSON.parse(localStorage.getItem(key+":gridStyle")||"null")}catch{return null}});
 const cells=paper?.boxes.filter(c=>c.b.id===selected?.id&&c.index!=null)||[];
 const cell=cells.find(c=>c.row===row&&c.index===col)||cells[0];
 const pos=cell?.pos??0,firstRow=selected?.header&&(selected.type!=="totals"||selected.layout==="أفقي")?-1:0;
 const region:Region=extent&&scope!=="جدول"?extent:{
  r:["جدول","عمود"].includes(scope)?firstRow:row,t:["جدول","عمود"].includes(scope)?-2:cell?.endRow??row,
  c:["جدول","صف"].includes(scope)?0:pos,l:["جدول","صف"].includes(scope)?-2:cell?.endPos??pos};
 
 function scopeTools(a:Block,fillOnly=false,fontOnly=false){
  const keys=selectionKeys(cells,region,scope);
  const target={...cellStyle(),...a.styles?.[keys[0]]};
  function edit(v:Partial<typeof target>){
   const styles={...a.styles};
   for(const k of keys)styles[k]={...cellStyle(),...styles[k],...v};
   update({styles})
  }
  const picker=<InvoiceFontPicker title={"خط "+scope} value={scope==="جدول"?a.font:target.font}
   change={font=>scope==="جدول"?update({font}):edit({font})}/>;
  if(fontOnly)return picker;
  if(fillOnly)return color("التعبئة",scope==="جدول"?a.bg:target.bg,bg=>scope==="جدول"?update({bg}):edit({bg}));
  return scope==="جدول"?<>{picker}{bc("لون الخط","color")}{bc("الخلفية","bg")}{bn("الحجم","size",4,60)}{bp("عريض","bold")}</>:<>
   {picker}{color("الخط",target.color,color=>edit({color}))}{color("الخلفية",target.bg,bg=>edit({bg}))}
   {num("الحجم",target.size||a.size,size=>edit({size}),4,60)}
   {toggle("عريض",target.bold,bold=>edit({bold}))}
   {list("المحاذاة",target.align,["","right","left","center"],align=>edit({align}))}
   <select aria-label="محاذاة عمودية" value={target.vertical} onChange={e=>edit({vertical:e.target.value})}><option value="">تلقائي</option><option value="top">أعلى</option><option value="middle">وسط</option><option value="bottom">أسفل</option></select>
   {button("مسح التنسيق",()=>edit(cellStyle()))}</>
 }
 function matrixTools(a:Block){
  const body=a.text.split("\n").map(r=>r.split("|")),i=Math.max(1,row+1),j=col;
  function splice(axis:string,at:number,del=0){
   const rows=body.map(r=>r.slice());
   if(axis==="row")rows.splice(at,del,...(del?[]:[rows[0].map(()=>"")]));
   else rows.forEach((r,k)=>r.splice(at,del,...(del?[]:[k?"":"حقل جديد"])));
   const remap=(id:number)=>id<at-(axis==="row"?1:0)?id:del&&id===at-(axis==="row"?1:0)?null:id+(del?-1:1);
   const columns:Block["columns"]={},rowSizes:Block["rowSizes"]={},styles:Block["styles"]={};
   for(const [k,v] of Object.entries(a.columns)){
    const n=axis==="row"?+k:remap(+k);if(n!==null)columns[n]=axis==="row"?v:{...v,order:-1}
   }
   for(const [k,v] of Object.entries(a.rowSizes||{})){
    const n=axis==="row"?remap(+k):+k;if(n!==null)rowSizes[n]=v
   }
   for(const [k,v] of Object.entries(a.styles)){
    const f=k.split(":"),idx=f[0]==="cell"?(axis==="row"?1:2):f[0]===axis?1:0;
    if(idx){const n=remap(+f[idx]);if(n===null)continue;f[idx]=String(n)}
    styles[f.join(":")]=v
   }
   update({text:rows.map(r=>r.join("|")).join("\n"),columns,rowSizes,styles,merge:"",linesGrid:[]});
   setScope("خلية");setExtent(null);pickCol(Math.min(j,rows[0].length-1));setRow(Math.min(row,rows.length-2))
  }
  return <>
   {button("صف أعلى",()=>splice("row",i))}{button("صف أسفل",()=>splice("row",i+1))}
   {button("عمود يمين",()=>splice("col",j))}{button("عمود يسار",()=>splice("col",j+1))}
   {button("حذف صف",()=>splice("row",i,1),false,body.length<=2||row<0)}
   {button("حذف عمود",()=>splice("col",j,1),false,body[0].length<=1)}
  </>
 }
 function borderPicker(a:Block,diagonal=false){
  return <div key={[a.id,scope,region.r,region.t,region.c,region.l].join(":")}><BorderPalette block={a} region={region} last={cell?.last??row} lastCol={cell?.lastCol??pos} scope={scope} diagonal={diagonal}
    apply={(edge,off)=>{setMode("");update(pattern(a,region,edge,pen,off))}}/></div>
 }
 function tablePanel(a:Block){
  const design=context==="تصميم الجدول";
  const count=source(a,invoiceColumns(d.invoiceSchema,doc)).headers.length;
  const resizeRow=(h:number)=>update(row<0?{headerHeight:h}:{rowSizes:{...a.rowSizes,[row]:h}});
  return <>{design?<>{group("التظليل والخط",scopeTools(a))}
   {group("الحدود",borderPicker(a))}
   {group("قطري",borderPicker(a,true))}
   {group("ضبط الحدود",button("إعادة ضبط حدود الجدول",()=>update({linesGrid:[],rules:"كاملة"})))}
   {group("نمط القلم",<><LedgerColorPicker label="لون الخط" value={pen.color} defaultColor="#334155" onChange={color=>setPen({...pen,color})}/>
   {num("مم",pen.size,size=>setPen({...pen,size}),.1,4,.1)}{list("النمط",pen.style,["متصل","متقطع","منقط","مزدوج"],style=>setPen({...pen,style}))}
   {button("تطبيق",()=>update(pattern(a,region,"الكل",pen)))}</>)}
   {group("تمييز",<>
     {button("العمود الأول",()=>update({styles:{...a.styles,"col:0":{...cellStyle(),...a.styles?.["col:0"],bold:true,bg:a.stripeColor}}}))}
     {button("العمود الأخير",()=>update({styles:{...a.styles,["col:"+(count-1)]:{...cellStyle(),...a.styles?.["col:"+(count-1)],bold:true,bg:a.stripeColor}}}))}
     {button("أعمدة متناوبة",()=>update({columns:Object.fromEntries(Array.from({length:count},(_,i)=>[i,{...column(),...a.columns[i],fill:i%2?a.stripeColor:""}])),stripes:false}))}
   </>)}
   {group("الأنماط",<>
    {styles.map(({name,patch})=><button key={name} onClick={()=>update(patch)} className="ps-swatch"><i style={{background:"linear-gradient("+patch.headColor+" 35%, "+(patch.bg||"white")+" 35% 65%, "+patch.stripeColor+" 65%)",border:"1px solid "+patch.stroke}}/>{name}</button>)}
   </>)}
   {group("نمطي",<>
    {button("حفظ النمط",()=>{const v={headColor:a.headColor,headTextColor:a.headTextColor,color:a.color,bg:a.bg,stroke:a.stroke,line:a.line,rules:a.rules,stripes:a.stripes,stripeColor:a.stripeColor,borderStyle:a.borderStyle,linesGrid:a.linesGrid};if(local(":gridStyle",JSON.stringify(v)))setSavedStyle(v)})}
    {button("استخدام نمطي",()=>savedStyle&&update(savedStyle),false,!savedStyle)}
   </>)}
   {["رأس الجدول","ألوان الجدول","محتوى الجدول"].map(s=>group(s,tableTools(s)))}
   {a.type==="totals"&&group("الإجماليات",controls("الإجماليات","نمط العرض"))}
  </>:<>
   {group("المقاسات",<>
    {num("ارتفاع الصف مم",row<0?a.headerHeight:a.rowSizes?.[row]||a.row,resizeRow,2,150)}
    {cell&&num("عرض العمود مم",cell.w,v=>{
      const ids=cells.filter(c=>c.row===row).map(c=>c.index!);
      if(ids.length<2){update({w:limit(v*100/inside,1,100)});return}
      const i=ids.indexOf(col),last=i===ids.length-1;
      if(i>=0)update(resizeColumns(a,ids,last?i-1:i,(v-cell.w)*(last?-1:1),inside*a.w/100))
    },3,inside)}
    {bn("عرض الجدول %","w",5,100)}
   </>)}
   {group("توزيع",<>
    {button("تساوي الأعمدة",()=>update({columns:Object.fromEntries(Array.from({length:count},(_,i)=>[i,{...column(),...a.columns[i],width:1}]))}))}
    {button("تساوي الصفوف",()=>update({rowSizes:{}}))}
    {button("عرض الصفحة",()=>update({w:100,x:0}))}
    {button("حسب المحتوى",()=>{const src=source(a,invoiceColumns(d.invoiceSchema,doc));update({columns:Object.fromEntries(src.headers.map((h,i)=>[i,{...column(),...a.columns[i],width:Math.min(30,Math.max(h.length,3,...src.rows.slice(0,250).map(r=>String(r[i]??"").length)))}]))})})}
   </>)}
   {a.type==="custom"&&group("إدراج وحذف",matrixTools(a))}
   {a.type==="custom"&&group("دمج وتقسيم",<>
     {button("دمج الخلايا",()=>update({merge:[region.r+1,region.c+1,region.l-region.c+1,region.t-region.r+1].join(",")}),false,region.r<0||region.t<region.r||region.l<region.c||(region.r===region.t&&region.c===region.l))}
     {button("فك الدمج",()=>update({merge:""}),false,!a.merge)}
   </>)}
   {["الأعمدة","الصفوف","الخلايا","تمدد الجدول","تعدد الصفحات"].map(s=>group(s,tableTools(s)))}
   {movement}
  </>}{selection}{editing}{arrows}</>
 }
 function frameTools(a:Block){
  const line=["line","arrow"].includes(a.type),box=!line&&a.type!=="ellipse";
  const all="يمين يسار أعلى أسفل",none="#00000000";
  const ink=a.stroke||(textOnly?"":d.accent),on=!!ink&&ink!==none&&a.edges!=="بدون";
  const sides=on?(a.edges||all).split(" "):[];
  const enable={stroke:on?ink:d.accent,edges:a.edges==="بدون"?all:a.edges};
  return <>
   {group("مظهر الإطار",<>
    {!line&&color("التعبئة",a.heading?d.accent:a.bg,bg=>update({bg,heading:false}))}
    {color("لون الحدود",on?ink:"",stroke=>update({...enable,stroke:stroke||none}))}
   </>)}
   {group("عرض الحد",<>
    {num("مم",a.line,line=>update({...enable,line}),.05,5,.05)}
    {[.15,.25,.5,.75,1,1.5,2].map(line=><button type="button" key={line} aria-pressed={on&&a.line===line} onClick={()=>update({...enable,line})}><span className="ps-stroke-sample" style={{borderTop:line*4+"px solid"}}/>{line}</button>)}
   </>)}
   {group("نمط الحد",Object.entries({"متصل":"solid","متقطع":"dashed","منقط":"dotted","مزدوج":"double"}).map(([borderStyle,style])=><button type="button" key={borderStyle} aria-pressed={on&&a.borderStyle===borderStyle} onClick={()=>update({...enable,borderStyle})}><span className="ps-stroke-sample" style={{borderTop:"4px "+style}}/>{borderStyle}</button>))}
   {box&&group("الجوانب",<>
    {button("الكل",()=>update({...enable,edges:all}),sides.length===4)}
    {all.split(" ").map(side=>toggle(side,sides.includes(side),v=>update({...enable,edges:(v?[...sides,side]:sides.filter(x=>x!==side)).join(" ")||"بدون"})))}
   </>)}
   {box&&group("الزوايا",bn("نصف القطر مم","radius"))}
  </>
 }
 function contextTools(a:Block){
   if(picked.some(x=>x.locked))return <>{selection}{editing}</>;
   const single=ids.length===1;
   if(isTable&&single)return tablePanel(a);
   const frameMode=single&&(context==="تنسيق مربع النص"||["line","arrow","rect","ellipse"].includes(a.type));
   const image=["image","signature","logo","stamp"].includes(a.type);
   return <>
    {frameMode?frameTools(a):typography}
    {image&&single&&group("الصورة",<>{upload("استبدال الصورة",src=>update({src}))}{list("تخطيط",a.fit,["احتواء","تمديد","تكرار"],fit=>update({fit}))}{align}</>)}
    {single&&["qr","barcode"].includes(a.type)&&group("المحتوى",fieldEdit)}
    {!frameMode&&!textOnly&&single&&!isTable&&border}
    {movement}
    {selection}
    {textOnly&&<>
      {group("التباعد",<>{bn("الأسطر","spacing",.9,4,.1)}{bn("الحروف","tracking",0,5,.1)}{bn("الفقرات","paragraph",0,20)}{bp("التفاف النص","wrap")}</>)}
      {group("الحشو الداخلي",(["padRight","padLeft","padTop","padBottom"] as const).map((k,i)=>num(["يمين","يسار","أعلى","أسفل"][i],a[k]>=0?a[k]:a.pad,n=>update({[k]:n}),0,50)))}
      {group("تنسيق سريع",controls("التنسيق","نسخ التنسيق"))}
    </>}
    {single&&group("التأثيرات",<>{bp("ظل","shadow")}{selected?.shadow&&bc("لون الظل","shadowColor")}{!frameMode&&!textOnly&&bc("الخلفية","bg")}{num("الشفافية %",Math.round(100*(1-a.opacity)),v=>update({opacity:1-v/100}),0,100,1)}{bn("المسافة التالية","gap")}{controls("الخصائص المتقدمة","الإظهار الشرطي")}</>)}
    {!single&&group("المجموعة",<>{button("تجميع",()=>{update({group:uid()});multiple(false)})}{button("فك التجميع",()=>update({group:""}))}</>)}
    {editing}{single&&arrows}
   </>
 }
 function ribbon(){
   if(panel==="all")return <Toolbox go={(name,part)=>{
     nav(name,part);
     if(name==="التنسيق"&&!["الأرقام","العملات"].includes(part)){
      if(selected){setPanel("context");setTool("");setSectionName(part==="الفقرة"?"التباعد":part)}else status("حدّد عنصراً من الورقة لعرض أدوات تنسيقه")
      return
     }
     focusGroup(part);
   }} query={query} search={setQuery}/>;
   if(contextual&&selected)return contextTools(selected);
   if(target)return <>
    {group(target,tab==="إدراج"&&target==="الصور"?images:tab==="إدراج"&&target==="الجداول"?<>{customTable}{insert("table")}{insert("totals")}{insert("payments")}{insert("plan")}</>:controls(tab,target))}

   </>;
   if(tab==="إدراج")return insertTools();
   const g=(i:number)=>group(tabs[tab][i],controls(tab,tabs[tab][i]));
   const seq=(...indexes:number[])=>indexes.map(g);
   switch(tab){
    case "التنسيق":return <>{editing}{selection}{group("الطبقات",layers())}{seq(4,5)}{group("متقدم",tabs["الخصائص المتقدمة"].map(v=>button(v,()=>{nav("الخصائص المتقدمة",v);focusGroup(v)})))}</>;
    case "ملف":return seq(3,0,1,4,5);
    case "إعداد الصفحة":return <>{seq(0,1,2,3,4,5,6,7)}{["إطار الصفحة","الجوانب","الخلفية","العلامة المائية"].map(v=>group(v,controls("الإطارات والخلفيات",v)))}</>;
    case "الإطارات والخلفيات":return seq(0,3,5,6);
    case "رأس المستند":return seq(0,1,2,3,4,5);
    case "الجداول":return <>{group("إنشاء الجدول",<>{customTable}{insert("table")}{insert("totals")}{insert("payments")}{insert("plan")}</>)}{isTable&&selected&&picked.length===1?seq(1,2,3,4,5,6,7,9,10):group("الجداول الموجودة",d.blocks.filter(a=>tables.includes(a.type)).map((a,i)=>button(kinds[a.type]+" "+(i+1),()=>{choose(a);locate(a)})))}</>;
    case "الإجماليات":return kind==="invoiceMovements"?<>{group("إظهار وإخفاء قيم ملخص الإجماليات",controls("الإجماليات",tabs["الإجماليات"][6]))}{group("حقول الإجماليات",fields(movementSummaryFields))}{seq(0,4,5,...(selected?.type==="totals"?[7]:[]))}</>:seq(0,1,2,3,4,5,...(selected?.type==="totals"?[6,7]:[]));
    case "التسديدات والأقساط":return <>{group("عرض التسديدات",controls("التسديدات والأقساط","عرض التسديدات"))}{group("بيانات التسديدات الظاهرة",controls("التسديدات والأقساط","بيانات التسديدات الظاهرة"))}{group("تنسيق عرض التسديدات",controls("التسديدات والأقساط","تنسيق عرض التسديدات"))}{group("التسديدات",insert("payments"))}{group("الأقساط",insert("plan"))}{group("ملخص الدفع",fields(["حالة السداد","عدد الأقساط","المسدّد","المتبقي","الاستحقاق"]))}</>;
    case "التذييل والتواقيع":return seq(0,2,5,6);
    case "التصميم والسمات":return <>
      {group("السمات الجاهزة",Object.entries(palettes).map(([k,v])=><button key={k} className="ps-swatch" aria-pressed={v===d.accent} onClick={()=>applyColor(v,k==="اقتصادي")}><i style={{background:v}}/>{k}</button>))}
      {group("الهوية التجارية",<>{color("لون الهوية",d.accent,v=>applyColor(v,d.ink),palettes["ماستر"])}{<InvoiceFontPicker title="الخط العام" value={d.font} change={font=>patch({font})} inherit={false}/>}{dp("توفير الحبر","ink")}</>)}
      {group("أنماط الجداول",button("توحيد الجداول",()=>patch({blocks:d.blocks.map(a=>tables.includes(a.type)&&!a.locked?{...a,headColor:d.accent,stripes:true,rules:"أفقية"}:a)})))}
      {group("السمة",<>{button("حفظ السمة محلياً",()=>{const v=JSON.stringify({font:d.font,accent:d.accent,frame:d.frame,background:d.background,ink:d.ink});if(local(":theme",v))setTheme(v)})}{theme&&button("تطبيق المحفوظة",()=>patch(JSON.parse(theme)))}</>)}
     </>;
    case "الترتيب والطبقات":return <>{selection}{group("العناصر",layers())}{movement}{selected&&seq(2,3,4,5)}</>;
    case "الخصائص المتقدمة":return seq(0,1,2,3,6);
    case "العرض والمعاينة":return <>
     {group("بيانات المعاينة",picker)}
     {group("المسطرة والشبكة",<>{toggle("الشبكة",snap,grid)}{toggle("المسطرة",ruler,rule)}{toggle("الهوامش",safe,guide)}</>)}
     {group("التكبير",<>{button("ملء الشاشة",()=>maximize(!full),full)}{button("ملاءمة العرض",()=>scale(100))}{button("ملاءمة الورقة",()=>scale(limit(100*((area.current?.clientHeight||500)-92)*width/(paperH*(area.current?.clientWidth||350)),25,200)))}{button("معاينة",()=>view(true))}</>)}
    </>;
    case "الطباعة والتصدير":return <>
     {group("الطابعة",<>{button("طباعة",()=>print("print"))}{button("اختبار",()=>print("print",true))}</>)}
     {group("تنزيل ومشاركة",<>{button("PDF",()=>print("pdf"))}{button("PNG",()=>print("png"))}{button("مشاركة",()=>print("share"))}</>)}
     {group("المستند",picker)}
     {group("النسخ والصفحات",<>{num("النسخ",copies,copyCount,1,10,1)}{input("الصفحات 1-3,5",range,setRange)}{dp("رمادي","gray")}{defaults}</>)}
    </>;
    default:return tabs[tab].map((_,i)=>g(i))
   }
 }
 const saveScreen=()=>{
  if(t.name.trim()){void run(()=>commit());return}
  select([]);multiple(false);nav("ملف","الحفظ");
  requestAnimationFrame(()=>board.current?.querySelector<HTMLInputElement>?.(".ps-commands label input:not([type])")?.focus())
 };
 function insertInto(b:Block,occupied=paper):Block{
  if(!d.sections)return b;
  const target=zone||zones[1];
  if(target===zones[1]||b.type==="break"){
   if(paper&&!tables.includes(b.type)&&b.type!=="break"){
    const room={...d,head:(paper.headEnd??d.top)-d.top,footer:paper.height-d.bottom-(paper.footStart??paper.height-d.bottom)};
    return {...place(room,occupied,pageNo,b),zone:zones[1]}
   }
   return {...b,zone:zones[1]}
  }
  return {...b,zone:target,placement:"flow",x:0,y:0,page:1}
 }
 function enterZone(z:Zone){
  setReceiptSelection(null);
  const next=enableZones(d);
  if(!d.sections){
   try{plan(next,doc,settings);change(next)}catch(e){status(String(e));return}
  }
  setZone(z);select([]);multiple(false);setMode("");setSectionName("");focusGroup("");setPanel("zones");expand(true);view(false);
  const mode=z===zones[0]?next.headMode:next.footMode,spec=z===zones[0]?next.headPages:next.footPages;
  if(z!==zones[1]&&!matches(mode,spec,pageNo+1,result.pages.length)){
   const dest=result.pages.findIndex((_,i)=>matches(mode,spec,i+1,result.pages.length));
   if(dest>=0)flip(dest)
  }
 }
 function zoneRibbon(){
  const z=zone||zones[1],head=z===zones[0],middle=z===zones[1];
  const mode=head?d.headMode:d.footMode;
  const table=d.blocks.find(a=>a.type==="table"&&areaOf(a)===zones[1]);
  return <Rail variant="ps-body ps-office ps-detail ps-emerald" label="مناطق الصفحة" key={z}>
   {group("مناطق الصفحة",<>{zones.map(v=>button(v,()=>enterZone(v),v===z))}{button("إنهاء",()=>{setZone(null);dismiss();nav("التنسيق")})}</>)}
   {middle?<>{group("جدول المواد",<>
    {table&&toggle("تكرار عناوين الأعمدة",table.repeatHeader,repeatHeader=>update({repeatHeader},[table.id]))}
    {dp("السماح بتقسيم الصف","splitRows")}{dp("ترحيل المجموع","carry")}
   </>)}
   {group("الملخص الحسابي",<>
    {kind==="invoiceMovements"?<span>الظهور: نهاية الكشف فقط</span>:list("الظهور",d.summaryMode,["الأخيرة","الكل"],summaryMode=>patch({summaryMode}))}
    {list("الموقع",d.summaryBottom?"أسفل الوسط":"بعد المحتوى",["بعد المحتوى","أسفل الوسط"],v=>patch({summaryBottom:v==="أسفل الوسط"}))}
   </>)}</>:<>
   {group(z,<>
    {list("الظهور",mode,repeats,v=>patch(head?{headMode:v}:{footMode:v}))}
    {["محددة","باستثناء"].includes(mode)&&input("مثل 2,5,7-9",head?d.headPages:d.footPages,v=>patch(head?{headPages:v}:{footPages:v}))}
    {dim("أقل ارتفاع",head?"head":"footer",0,Math.max(0,paperH-d.top-d.bottom-25))}
    {dim("عن الحافة",head?"top":"bottom")}
   </>)}
   {!head&&group("رقم الصفحة",<>
    {dp("ترقيم الصفحات","pageNumbers")}
    {list("الصيغة",d.numberStyle,["رقم من المجموع","صفحة من","رقم فقط"],numberStyle=>patch({numberStyle}))}
    {list("المحاذاة",d.numberAlign==="right"?"يمين":d.numberAlign==="left"?"يسار":"وسط",["يمين","وسط","يسار"],v=>patch({numberAlign:v==="يمين"?"right":v==="يسار"?"left":"center"}))}
    {num("الحجم",d.numberSize,numberSize=>patch({numberSize}),6,28,1)}{dc("لون الترقيم","numberColor")}
   </>)}</>}
  </Rail>
 }
 function changeReceipt(r:ReceiptDesign){
  const next=normalizeReceiptDesign(r,d)!;
  patch({settlementDesign:next,settlementFields:next.fields.map(f=>f.key).join("|")});
 }
 function openReceiptEditor(hit:ReceiptSelection={part:"background"},inserted=false){
  if(!inserted&&!d.settlementDesign)changeReceipt(defaultReceiptDesign(d));
  select([]);setZone(null);write("");multiple(false);setSectionName("");focusGroup("");setPanel("detail");
  main("التسديدات والأقساط");setReceiptSelection(hit);setReceiptTab(inserted?"البيانات":hit.field?"تنسيق المحدد":"التخطيط");expand(true);view(false);
 }
 function receiptTools(){
  const r=d.settlementDesign||defaultReceiptDesign(d),hit=receiptSelection||{part:"background"};
  const f=r.fields.find(f=>f.key===hit.field),part=hit.part==="label"?"label":"value",style=f?.[part==="label"?"labelStyle":"valueStyle"];
  const totals=d.blocks.find(b=>b.type==="totals"&&b.receiptTotals&&hit.instance?.startsWith("totals-"+b.id+"-"));
  const change=(v:Partial<ReceiptDesign>)=>changeReceipt({...r,...v});
  const chooseField=(k:SettlementField,part:ReceiptPart="value")=>{setReceiptSelection({field:k,part,instance:receiptSelection?.instance});setReceiptTab("تنسيق المحدد")};
  const fieldPatch=(v:Partial<NonNullable<typeof f>>)=>{if(f)change({fields:r.fields.map(a=>a.key===f.key?{...a,...v}:a)})};
  const partPatch=(v:Partial<ReceiptText>)=>{if(f)changeReceipt(editReceiptText(r,f.key,part,v))};
  const paintColor=(label:string,value:string,fn:(v:string)=>void)=><LedgerColorPicker label={label} value={value} defaultColor="" gradients={false} onChange={fn} preview={v=>{if(v===null){tryTint(null);return}samplingColor.current=true;try{fn(v)}finally{samplingColor.current=false}}}/>;
  const alignLabels=["يمين","وسط","يسار"],aligns=["right","center","left"] as const;
  const tabs=["البيانات","التخطيط","تنسيق المحدد","الخلفية والحدود"];
  let content:React.ReactNode;
  if(receiptTab==="البيانات")content=<>
    {group("الحقول الظاهرة",settlementFields.map(k=>toggle(k,r.fields.some(a=>a.key===k),v=>{
      const next=toggleReceiptField(r,k,v,d);if(next===r){status("اختر معلومة واحدة على الأقل");return}
      changeReceipt(next);if(!v&&hit.field===k)setReceiptSelection({part:"background",instance:hit.instance})
    })))}
    {group("الترتيب",r.fields.map((a,i)=><div key={a.key} className="receipt-order-line">
      <button type="button" onClick={()=>chooseField(a.key)}>{i+1}. {a.label||a.key}</button>
      <button type="button" aria-label={"تقديم "+a.key} disabled={i===0} onClick={()=>changeReceipt(reorderReceipt(r,a.key,-1))}>↑</button>
      <button type="button" aria-label={"تأخير "+a.key} disabled={i===r.fields.length-1} onClick={()=>changeReceipt(reorderReceipt(r,a.key,1))}>↓</button>
    </div>))}
  </>;
  else if(receiptTab==="التخطيط")content=<>
    {totals&&group("الإجماليات",<>
      {button("تحديد الإجماليات",()=>choose(totals))}
      {button("حذف الإجماليات",()=>{patch({blocks:d.blocks.filter(b=>b.id!==totals.id)});dismiss()},false,totals.locked)}
    </>)}
    {group("طريقة العرض",<>{button("أنماط جاهزة",()=>showReceiptGallery(true))}{button("نمط كشف مختصر",()=>{
        const keys=["المتبقي قبل التسديد","المسدّد","المتبقي بعد التسديد"] as const;
        const fields=keys.map((k,i)=>{
         const f=receiptField(k,i,d);
         return {...f,label:i===0?"المجموع قبل التسديد":i===1?"التسديد":"المتبقي",
          labelStyle:{...f.labelStyle,size:12,edges:i===2?"أعلى":"تلقائي"},
          valueStyle:{...f.valueStyle,size:13,align:"right" as const,edges:i===2?"أعلى":"تلقائي"}}
        });
        changeReceipt({...r,mode:"جدول عمودي",fields,hiddenFields:[],showLabels:true,width:100,align:"right",labelWidth:35,rowHeight:6,bg:"#dff6ef",lineColor:"#168776",outer:false,horizontal:false,vertical:false,radius:1.5,padding:1.5,gap:1,image:"",shape:"مستطيل"});
        setReceiptSelection({part:"background",instance:hit.instance})
      })}
      {list("نمط التصميم",r.mode,[...receiptModes],v=>change({mode:v as ReceiptMode}))}
      {toggle("إظهار رؤوس الحقول",r.showLabels,v=>{change({showLabels:v});if(!v&&hit.part==="label")setReceiptSelection({field:hit.field,part:"value",instance:hit.instance})})}
      {placementControls()}</>)}
    {group("المقاسات",<>{num("عرض الشريط %",r.width,v=>change({width:v}),30,100,1)}
      {list("محاذاة الشريط",alignLabels[aligns.indexOf(r.align)],alignLabels,v=>change({align:aligns[alignLabels.indexOf(v)]}))}
      {r.mode==="جدول عمودي"&&<>{num("عرض عمود العناوين %",r.labelWidth,v=>change({labelWidth:v}),8,92,1)}{list("مكان عمود القيم",r.valueFirst?"يمين":"يسار",["يمين","يسار"],v=>change({valueFirst:v==="يمين"}))}</>}
      {r.mode!=="تصميم حر"&&r.mode!=="جدول عمودي"&&num("الأعمدة في السطر",r.columns,v=>change({columns:v}),1,6,1)}
      {r.mode==="تصميم حر"?num("ارتفاع التصميم mm",r.height,v=>change({height:v}),5,250,1):num("ارتفاع الصف mm",r.rowHeight,v=>change({rowHeight:v}),2,100,.5)}
      {num("الحشوة mm",r.padding,v=>change({padding:v}),0,8,.5)}{num("التباعد mm",r.gap,v=>change({gap:v}),0,8,.5)}</>)}
    {group("تحديد عنصر",r.fields.map(a=>button(a.label||a.key,()=>chooseField(a.key),a.key===hit.field)))}
  </>;
  else if(receiptTab==="تنسيق المحدد")content=f&&style?<>
    {group("العنصر المحدد",<>{list("الحقل",f.key,r.fields.map(a=>a.key),v=>chooseField(v as SettlementField,part))}
      {button("العنوان",()=>chooseField(f.key,"label"),part==="label",!r.showLabels)}
      {button("القيمة",()=>chooseField(f.key,"value"),part==="value")}
      {part==="label"&&<label>اسم العنوان<input aria-label="اسم عنوان التسديد" value={f.label} onChange={e=>fieldPatch({label:e.target.value})}/></label>}
      {button("إخفاء الحقل",()=>{if(r.fields.length===1){status("اختر معلومة واحدة على الأقل");return}changeReceipt(toggleReceiptField(r,f.key,false,d));setReceiptSelection({part:"background",instance:hit.instance})})}</>)}
    {group("الخط",<><InvoiceFontPicker title="خط المحدد" value={style.font} change={font=>partPatch({font})}/>
      {num("حجم خط المحدد",style.size,size=>partPatch({size}),4,40,1)}
      {toggle("غامق",style.bold,bold=>partPatch({bold}))}{toggle("مائل",style.italic,italic=>partPatch({italic}))}
      {toggle("تسطير",style.underline,underline=>partPatch({underline}))}
      {paintColor("لون نص المحدد",style.color,color=>partPatch({color}))}{paintColor("خلفية المحدد",style.bg,bg=>partPatch({bg}))}
      {list("محاذاة المحدد",alignLabels[aligns.indexOf(style.align)],alignLabels,v=>partPatch({align:aligns[alignLabels.indexOf(v)]}))}</>)}
    {group("حدود المحدد",<>{button("تلقائي",()=>partPatch({edges:"تلقائي"}),style.edges==="تلقائي")}{button("بدون حدود",()=>partPatch({edges:"بدون"}),style.edges==="بدون")}
      {["أعلى","أسفل","يمين","يسار"].map(edge=>toggle(edge,style.edges.split(" ").includes(edge),v=>{
       const current=style.edges.split(" ").filter(x=>["أعلى","أسفل","يمين","يسار"].includes(x));
       partPatch({edges:(v?[...current,edge]:current.filter(x=>x!==edge)).join(" ")||"بدون"})
      }))}</>)}
    {group("الحجم والموقع",r.mode==="تصميم حر"?<>
      {num("الموقع من اليسار %",style.x,x=>partPatch({x}),0,100-style.w,1)}
      {num("الموقع من الأعلى mm",style.y,y=>partPatch({y}),0,250,1)}
      {num("عرض المحدد %",style.w,w=>partPatch({w}),4,100,1)}
      {num("ارتفاع المحدد mm",style.h,h=>partPatch({h}),2,150,1)}
      <small>اسحب المقبض الأزرق للتحريك أو تغيير العرض.</small>
    </>:<>
      {r.mode==="جدول عمودي"?num("عرض عمود العناوين %",r.labelWidth,v=>change({labelWidth:v}),8,92,1):num("وزن عرض هذا العمود",f.weight,weight=>fieldPatch({weight}),.15,12,.25)}
      {r.mode!=="جدول عمودي"&&part==="label"?num("ارتفاع رأس الحقل mm",f.labelHeight,labelHeight=>fieldPatch({labelHeight}),0,100,.5):num("ارتفاع صف الحقل mm",f.rowHeight,rowHeight=>fieldPatch({rowHeight}),0,100,.5)}
      {button("تقديم",()=>changeReceipt(reorderReceipt(r,f.key,-1)),false,r.fields[0].key===f.key)}
      {button("تأخير",()=>changeReceipt(reorderReceipt(r,f.key,1)),false,r.fields.at(-1)?.key===f.key)}
    </>)}
  </>:group("اختر عنواناً أو قيمة",r.fields.map(a=>button(a.label||a.key,()=>chooseField(a.key))));
  else content=<>
    {group("خلفية الشريط",<>{paintColor("لون الخلفية",r.bg,bg=>change({bg}))}
      {list("الشكل",r.shape,["مستطيل","بيضاوي"],v=>change({shape:v as ReceiptDesign["shape"]}))}
      {num("استدارة الزوايا",r.radius,radius=>change({radius}),0,15,.5)}
      {upload("إدراج صورة خلفية",image=>change({image}))}
      {r.image&&<>{list("طريقة عرض الصورة",r.imageFit,["احتواء","تمديد"],v=>change({imageFit:v as ReceiptDesign["imageFit"]}))}{button("إزالة الصورة",()=>change({image:""}))}</>}</>)}
    {group("الحدود",<>{toggle("الإطار الخارجي",r.outer,outer=>change({outer}))}
      {toggle("الخطوط الأفقية",r.horizontal,horizontal=>change({horizontal}))}
      {toggle("الخطوط العمودية",r.vertical,vertical=>change({vertical}))}
      {paintColor("لون الحدود",r.lineColor,lineColor=>change({lineColor}))}{num("سماكة الحدود",r.lineWidth,lineWidth=>change({lineWidth}),.1,3,.1)}</>)}
  </>;
  return <div className="receipt-designer-tools">
    <div className="receipt-selection-bar"><strong>{f?(part==="label"?"عنوان: ":"قيمة: ")+f.label:"تصميم شريط التسديد"}</strong><small>{totals?"ملخص الإجماليات في موضعه على الورقة":d.settlementRepeat==="نهاية الكشف"?"ملخص إجمالي مرة واحدة في نهاية الكشف":d.settlementRepeat==="بعد كل تسديد ونهاية الكشف"?"عند كل تسديد، وملخص إجمالي واحد في النهاية":"يتكرر هذا التصميم عند كل تسديد"}</small><button type="button" onClick={dismiss} aria-label="إنهاء تنسيق التسديد"><X size={16}/></button></div>
    <Rail label="أدوات التسديد" variant="ps-secondary" active={receiptTab}>{tabs.map(name=><button key={name} type="button" aria-pressed={name===receiptTab} onClick={()=>setReceiptTab(name)}>{name}</button>)}</Rail>
    <Rail label="تنسيق شريط التسديد" variant="ps-body ps-office ps-emerald" key={receiptTab}>{content}</Rail>
  </div>;
 }
 function startReceiptDrag(e:React.PointerEvent<HTMLButtonElement>,q:Box,action:"move"|"width"|"height",groupBox:Box){
  const r=d.settlementDesign,hit=q.receipt,field=r?.fields.find(f=>f.key===hit?.field);
  if(!r||!hit||!field||!paper||hit.part==="background")return;
  const element=e.currentTarget.closest(".ps-paper")?.getBoundingClientRect();
  if(!element)return;
  e.stopPropagation();e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);
  const part=hit.part,style=part==="label"?field.labelStyle:field.valueStyle;
  const inner=groupBox.w-2*Math.min(r.padding,groupBox.w/8);
  const make=(px:number,py:number):ReceiptDesign=>{
   const dx=px*paper.width/element.width,dy=py*paper.height/element.height;
   if(r.mode==="تصميم حر")return editReceiptText(r,field.key,part,action==="move"?{x:style.x+dx*100/inner,y:style.y+dy}:action==="width"?{w:style.w+dx*100/inner}:{h:style.h+dy});
   if(action==="height")return {...r,fields:r.fields.map(f=>f.key===field.key?{...f,[r.mode!=="جدول عمودي"&&part==="label"?"labelHeight":"rowHeight"]:Math.max(2,Math.min(100,q.h+dy))}:f)};
   if(r.mode==="جدول عمودي")return {...r,labelWidth:Math.max(8,Math.min(92,r.labelWidth+(r.valueFirst?1:-1)*dx*100/inner))};
   // Resize only the selected column by changing its weight, leaving other columns
   // and the total width intact. The handle sits at its physical left edge.
   const peers=paper.boxes.filter(c=>c.receipt?.instance===hit.instance&&c.receipt?.part===part&&c.y===q.y&&c.receipt.field);
   const total=peers.reduce((n,c)=>n+c.w,0),other=peers.filter(c=>c.receipt?.field!==field.key).reduce((n,c)=>n+(r.fields.find(f=>f.key===c.receipt?.field)?.weight||0),0);
   if(other<=0||total<=0)return r;
   const target=Math.max(total*.06,Math.min(total*.94,q.w-dx));
   return {...r,fields:r.fields.map(f=>f.key===field.key?{...f,weight:Math.max(.15,Math.min(12,target*other/(total-target)))}:f)};
  };
  receiptDrag.current={pointer:e.pointerId,startX:e.clientX,startY:e.clientY,next:r,make};
 }
 function moveReceiptDrag(e:React.PointerEvent<HTMLButtonElement>){
  const drag=receiptDrag.current;if(!drag||drag.pointer!==e.pointerId)return;
  e.stopPropagation();drag.next=drag.make(e.clientX-drag.startX,e.clientY-drag.startY);
  tryTint({...d,settlementDesign:drag.next});
 }
 function finishReceiptDrag(e:React.PointerEvent<HTMLButtonElement>,cancel=false){
  const drag=receiptDrag.current;if(!drag||drag.pointer!==e.pointerId)return;
  e.stopPropagation();receiptDrag.current=null;tryTint(null);
  if(!cancel&&Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)>2)changeReceipt(drag.make(e.clientX-drag.startX,e.clientY-drag.startY));
 }
 function visibleRibbon(){
  if(receiptSelection)return receiptTools();
  if(panel==="zones")return zoneRibbon();
  const body=ribbon();
  const sections=new Map<string,React.ReactNode>();
  function collect(children:React.ReactNode){
   React.Children.forEach(children,node=>{
    if(!React.isValidElement<any>(node))return;
    if(node.type===React.Fragment)collect(node.props.children);
    else if(node.props.role==="group")sections.set(node.props["aria-label"],node)
   })
  }
  collect(body);
  const rail=(content:React.ReactNode,detail="")=><Rail key={activeTab+"|"+detail+"|"+(selected?.id||"")} variant={"ps-body ps-office "+(detail?"ps-detail":"ps-direct")+(contextual?" ps-emerald":"")} label="الأدوات">{content}</Rail>;
  if(panel==="all")return rail(body,"بحث");
  const detail=target||(sections.has(sectionName)?sectionName:"");
  if(detail)return <div className="ps-subtools">
    <button type="button" className="ps-back-tools" aria-label="العودة إلى شريط الأدوات" onClick={()=>{focusGroup("");setSectionName("");setMode("");showTable(false);
     const offset=target?0:railOffset.current;railOffset.current=0;
     requestAnimationFrame(()=>{const strip=board.current?.querySelector<HTMLElement>(".ps-direct .ps-track");if(strip)strip.scrollLeft=offset})
    }}><ArrowRight/>رجوع</button>
    {rail(sections.get(detail)||body,detail)}
  </div>;
  const used=new Set<string>();
  const link=(name:string,label=name)=>{
   if(!sections.has(name))return null;
   used.add(name);
   return button(label,()=>{railOffset.current=board.current?.querySelector<HTMLElement>(".ps-direct .ps-track")?.scrollLeft||0;setMode("");if(name==="الجداول")showTable(true);setSectionName(name)})
  };
  const direct=(name:string)=>{used.add(name);return sections.get(name)};
  const links=(...names:string[])=>names.map(n=>link(n));
  const tools:React.ReactNode[]=[];
  function pack(title:string,content:React.ReactNode){tools.push(group(title,content))}
  const clipboardTools=()=>{
   used.add("التحرير");
   pack("الحافظة",<>
    {button("لصق",()=>paste(clipboard),false,!clipboard.length)}
    {button("قص",()=>{copyBlocks(picked);patch({blocks:d.blocks.filter(a=>!current.includes(a.id))});dismiss()},false,!picked.length||picked.some(a=>a.locked))}
    {button("نسخ",()=>copyBlocks(picked),false,!selected)}
   </>);
   pack("تحرير العنصر",<>
    {button("تكرار",()=>paste(picked),false,!selected)}
    {button("حذف",()=>{patch({blocks:d.blocks.filter(a=>!current.includes(a.id))});dismiss()},false,!current.length)}
   </>)
  };
  const textButtons=()=>pack("الخط",<>
    {button("غامق",()=>update({bold:!selected?.bold}),!!selected?.bold,!textOnly)}
    {button("مائل",()=>update({italic:!selected?.italic}),!!selected?.italic,!textOnly)}
    {button("تسطير",()=>update({underline:!selected?.underline}),!!selected?.underline,!textOnly)}
    {textOnly&&bc("لون الخط","color")}
    {textOnly&&button("وسط",()=>update({align:"center"}),selected?.align==="center")}
  </>);
  if(contextual&&selected){
   if(picked.some(a=>a.locked)){tools.push(direct("التحديد"),direct("التحرير"))}
   else if(activeTab==="تصميم الجدول"){
    if(supportsReceiptTotals&&selected.type==="totals")
      pack("الإجماليات",button("تنسيق التسديد",()=>editTotals(selected)));
    pack("تصميم · "+scope,<>{scopeTools(selected,false,true)}{link("الأنماط")}{scopeTools(selected,true)}{link("الحدود")}</>);
    pack("رسم الحدود",<>
     {button("قلم",()=>setMode(mode==="رسم"?"":"رسم"),mode==="رسم")}
     {button("ممحاة",()=>setMode(mode==="مسح"?"":"مسح"),mode==="مسح")}
     {button("الشبكة",()=>setMesh(!mesh),mesh)}
     {link("نمط القلم")}{links("قطري","ضبط الحدود")}
    </>);
    pack("تنسيق",<>{link("التظليل والخط","الخط")}{links("ألوان الجدول","رأس الجدول","تمييز","نمطي")}</>)
   }else if(activeTab==="تخطيط الجدول"){
    tools.push(direct("المقاسات"));
    pack("بنية الجدول",<>{links("إدراج وحذف","دمج وتقسيم","توزيع","الأعمدة","الصفوف","الخلايا")}</>)
   }else if(sections.has("مظهر الإطار")){
    tools.push(direct("مظهر الإطار"));
    pack("المخطط",<>{links("عرض الحد","نمط الحد","الجوانب","الزوايا","التأثيرات")}{button("بلا حدود",()=>update({stroke:"#00000000"}))}</>);
    clipboardTools()
   }else if(textOnly){
    textButtons();
    pack("النص",<>{links("المحتوى","الخط","الألوان","المحاذاة","الإطار","التباعد")}</>);
    clipboardTools()
   }else{
    if(sections.has("الصورة"))tools.push(direct("الصورة"));
    pack("العنصر",<>{links("المحتوى","الحجم","تحريك","الإطار","التأثيرات")}</>);
    clipboardTools()
   }
  }else switch(tab){
   case "التنسيق":
    clipboardTools();textButtons();
    pack("تنظيم",<>{links("التحديد","الطبقات","الأرقام","العملات","متقدم")}</>);break;
   case "إدراج":
    pack("إدراج",<>
     {insert("text","نص","اكتب هنا")}
     {upload("صورة",src=>add("image","",{src,h:25,w:35}))}
     {link("الأشكال","أشكال")}{link("الجداول","جدول")}{link("الرموز","رموز")}{link("الحقول التلقائية","حقول")}
    </>);
    pack("المناطق",zones.map(z=>button(z,()=>enterZone(z))));
    pack("الفاتورة",<>
     {insert("table","جدول المواد")}{insert("totals","الإجماليات")}
     {links("المؤسسة","الأطراف","الفاتورة","المالية","التسديدات","التاريخ والوقت")}
    </>);
    pack("عناصر",<>{link("النصوص","نصوص إضافية")}{link("الصور","شعار وتوقيع")}{links("الخطوط","الملاحظات","رأس وتذييل")}</>);break;
   case "ملف":
    pack("القالب",<>{button("حفظ",saveScreen)}{link("إدارة القالب")}{links("جديد","فتح","الإصدارات","الاستيراد والتصدير")}</>);break;
   case "إعداد الصفحة":
    pack("المناطق",zones.map(z=>button(z,()=>enterZone(z))));
    pack("الورقة",<>{links("حجم الورقة","الاتجاه","الهوامش","الأبعاد","الخلفية","إطار الصفحة")}</>);break;
   case "الإجماليات":
    if(kind==="invoiceMovements"){tools.push(direct("إظهار وإخفاء قيم ملخص الإجماليات"));pack("تخصيص",links("حقول الإجماليات","المجموع","الأرصدة","التفقيط","التنسيق"));}break;
   case "التصميم والسمات":
    pack("تصميم",<>{links("السمات الجاهزة","الهوية التجارية","أنماط الجداول","السمة")}</>);break;
   case "العرض والمعاينة":
    pack("عرض",<>{button("معاينة",()=>view(true))}{button("ملء الشاشة",()=>maximize(!full),full)}
     {button("الشبكة",()=>grid(!snap),snap)}{button("المسطرة",()=>rule(!ruler),ruler)}{button("الهوامش",()=>guide(!safe),safe)}
     {link("التكبير")}{link("بيانات المعاينة")}</>);used.add("المسطرة والشبكة");break;
   case "الطباعة والتصدير":
    tools.push(direct("الطابعة"),direct("تنزيل ومشاركة"));break
  }
  const extra=Array.from(sections.keys()).filter(name=>!used.has(name));
  if(extra.length)pack("أدوات إضافية",links(...extra));
  if(!tools.length)return rail(body,"أخرى");
  return rail(tools)
 }
 const surface=()=>area.current?.querySelector<HTMLElement>('[data-paper-page="'+(pageNo+1)+'"] .ps-paper')||null;
 const hold=useRef<{timer:number;x:number;y:number}|null>(null);
 function cancelHold(){if(hold.current)window.clearTimeout(hold.current.timer);hold.current=null}
 useEffect(()=>cancelHold,[]);
 function startHold(e:React.PointerEvent<HTMLButtonElement>,a:Block){
  cancelHold();
  if(!e.isPrimary||e.button!==0)return;
  const el=e.currentTarget;
  hold.current={x:e.clientX,y:e.clientY,timer:window.setTimeout(()=>{
   if(!el.isConnected)return;
   cancelHold();suppress.current=true;
   const release=()=>{window.removeEventListener("pointerup",release);window.removeEventListener("pointercancel",release);setTimeout(()=>suppress.current=false,250)};
   window.addEventListener("pointerup",release);window.addEventListener("pointercancel",release);
   const groupIds=a.group?d.blocks.filter(q=>q.group===a.group).map(q=>q.id):[a.id];
   select([...new Set([...groupIds,...ids])]);multiple(true);setPanel("context");expand(true);setSectionName("");setTool("")
  },520)};
 }
 function quickTools(){
  if(!selected||preview||writing||busy||confirm||!paper||!contextual)return null;
  const cell=isTable&&ids.length===1&&scope==="خلية" ? paper.boxes.find(q=>q.b.id===selected.id&&q.index===col&&q.row===row):undefined;
  const rect=cell||bounds(paper,ids);
  if(!rect)return null;
  const single=picked.length===1,locked=picked.some(a=>a.locked);
  const image=["image","signature","logo","stamp"].includes(selected.type);
  const shape=["rect","ellipse","line","arrow"].includes(selected.type);
  function tools(name="",tab=""){
   expand(true);setPanel("context");setMode("");focusGroup("");setSectionName(name);
   setTool(tab||(isTable&&single?"تخطيط الجدول":""))
  }
  const edit=()=>{
   if(locked){update({locked:false});return}
   if(single&&selected.type==="text"){write(selected.id);return}
   if(!single){tools("المجموعة");return}
   if(isTable){
    if(selected.type==="totals")tools("الإجماليات","تصميم الجدول");
    else tools(selected.type==="custom"?"إدراج وحذف":"الأعمدة");
   }else tools(image?"الصورة":shape?"مظهر الإطار":"المحتوى")
  };
  function remove(){patch({blocks:d.blocks.filter(a=>!current.includes(a.id))});dismiss()}
  const more:{label:string;run:()=>void;disabled?:boolean}[]=[];
  function addTool(label:string,run:()=>void,disabled=false){more.push({label,run,disabled})}
  if(!locked){
   if(single&&isTable){
    addTool("الحدود",()=>tools("الحدود","تصميم الجدول"));
    addTool("التظليل والخط",()=>tools("التظليل والخط","تصميم الجدول"));
    addTool("الصفوف",()=>tools("الصفوف"));addTool("الأعمدة",()=>tools("الأعمدة"))
   }else if(textOnly){
    addTool("الخط",()=>tools("الخط"));addTool("الألوان",()=>tools("الألوان"))
   }else if(image&&single){
    addTool("استبدال الصورة",()=>tools("الصورة"));addTool("تدوير 90°",()=>update({angle:((selected.angle+270)%360)-180}))
   }else if(shape&&single)addTool("التعبئة والحدود",()=>tools("مظهر الإطار"));
   if(single&&areaOf(selected)===zones[1]&&selected.type!=="table"&&d.blocks.some(b=>b.type==="table")){
    addTool("التحرك مع الجدول",followTable);addTool("تثبيت في الصفحة",pinHere)
   }
   addTool("قص",()=>{copyBlocks(picked);remove()});
   addTool("نسخ التنسيق",captureStyle);addTool("لصق التنسيق",()=>update(style),!Object.keys(style).length);
   addTool("الموقع بالأرقام",()=>tools("الموقع من أعلى اليسار"));
   addTool("المحاذاة",()=>tools("محاذاة مع الورقة"));
   if(single){
    addTool("الحجم",()=>tools("الحجم"));addTool("للمقدمة",()=>reorder(999));addTool("للخلف",()=>reorder(-999))
   }else{
    addTool("تجميع",()=>{update({group:uid()});multiple(false)});
    addTool("فك التجميع",()=>update({group:""}),!picked.some(a=>a.group))
   }
  }
  addTool("لصق",()=>paste(clipboard),!clipboard.length);
  addTool(locked?"فتح القفل":"قفل",()=>update({locked:!locked}));
  addTool(multi?"إنهاء التحديد المتعدد":"تحديد متعدد",()=>multiple(!multi));
  addTool("خصائص العنصر",()=>tools("",contextTabs[0]));
  return <FloatingTools key={ids.join("|")+pageNo} surface={surface} box={rect} width={width} height={paper.height} locked={locked}
   edit={{label:locked?"فتح القفل":"تحرير",run:edit}}
   move={{label:"نقل",disabled:locked,run:()=>{if(!suppress.current)tools("تحريك")}}}
   drag={e=>{if(!locked)drag(e,selected,"move",true)}}
   copy={{label:"نسخ",run:()=>{copyBlocks(picked);status("تم نسخ المحدد")}}}
   duplicate={{label:"تكرار",run:()=>paste(picked)}} remove={{label:"حذف",run:remove,disabled:locked}} more={more}/>
 }
 const screen=<section onKeyDown={e=>{
  if(preview||!selected||busy||confirm||(e.target as Element).closest?.("input,textarea,select"))return;
  const dirs:Record<string,number[]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
  if(e.key==="Escape"){dismiss();return}
  if(dirs[e.key]){e.preventDefault();const [x,y]=dirs[e.key];shift(x*step*fx,y*step*fy)}
 }} dir="rtl" ref={board} className={"ps-studio ps-editor "+(full?"ps-full":"")}>
 {quickTools()}
 <header className="ps-bar" inert={busy||!!confirm}>
  <button aria-label="إغلاق المصمم" onClick={()=>dirty?ask({msg:"الخروج والاحتفاظ بمسودة محلية؟",fn:()=>{if(local(":draft",JSON.stringify({t:{...t,design:undefined},design:d})))close()}}):close()}><X/></button>
  <button className="ps-name" onClick={()=>nav("ملف","الحفظ")}><strong>{t.name||(kind==="sales"?"مصمّم الفاتورة":"مصمّم القالب")}</strong><small>{dirty?"تغييرات غير محفوظة":kind==="sales"?"قالب فاتورة البيع":"قالب الطباعة"}</small></button>
  <button aria-label="تراجع" disabled={!undo.current.length} onClick={()=>moveHistory()}><Undo2/></button>
  <button aria-label="إعادة" disabled={!redo.current.length} onClick={()=>moveHistory(false)}><Redo2/></button>
  <button aria-label="معاينة" aria-pressed={preview} onClick={()=>view(!preview)}><Eye/></button>
  <button aria-label="الطباعة" onClick={()=>nav("الطباعة والتصدير")}><Printer/></button>
  <button className="ps-save" disabled={busy} onClick={saveScreen}><Save/> {busy?"…":"حفظ"}</button>
 </header>
 {(msg||result.warnings.length>0)&&<div className="ps-notice" role="status">{msg} {result.warnings.join(" · ")}{msg&&<button aria-label="إغلاق الرسالة" onClick={()=>status("")}><X/></button>}</div>}
 <div className="ps-stage" inert={busy||!!confirm}>
 {!preview&&<section className="ps-ribbon" aria-label="أدوات تصميم القالب">
  <div className="ps-topline">
   <button aria-label="بحث في الأدوات" aria-pressed={open&&panel==="all"} onClick={()=>{setMode("");setPanel(panel==="all"?"detail":"all");setQuery("");expand(true)}}><Search/></button>
   <Rail label="التبويبات الرئيسية" variant="ps-primary" active={activeTab}>
    {officeTabs.filter(name=>["ملف","التنسيق","إدراج","إعداد الصفحة","التصميم والسمات","العرض والمعاينة","الطباعة والتصدير"].includes(name)||name==="التسديدات والأقساط"&&supportsReceiptTotals||name==="الإجماليات"&&kind==="invoiceMovements").map(name=>{
     const Icon=icons[name];
     return <button key={name} aria-pressed={activeTab===name} onClick={()=>{board.current?.querySelector?.(".ps-office .ps-track")?.scrollTo?.(0,0);nav(name)}}><Icon/>{({"التنسيق":"الرئيسية","إعداد الصفحة":"الصفحة","التصميم والسمات":"تصميم","العرض والمعاينة":"عرض","الطباعة والتصدير":"طباعة","التسديدات والأقساط":"التسديدات والأقساط"} as Record<string,string>)[name]||labelOf(name)}</button>
    })}
    {zone&&<button className="ps-contextual" aria-pressed={panel==="zones"} onClick={()=>enterZone(zone)}>{zone}</button>}
    {receiptSelection&&<button className="ps-contextual" aria-pressed={true} onClick={()=>expand(true)}><Paintbrush/>تنسيق التسديد</button>}
    {contextTabs.map(name=><button key={name} className="ps-contextual" aria-pressed={activeTab===name} onClick={()=>{setMode("");setSectionName("");setTool(name);setPanel("context");expand(true);board.current?.querySelector?.(".ps-office .ps-track")?.scrollTo?.(0,0)}}><Paintbrush/>{name}</button>)}
   </Rail>
   <button aria-label={open?"طي الأدوات":"فتح الأدوات"} aria-expanded={open} onClick={()=>{setMode("");expand(!open)}}>{open?<ChevronUp/>:<ChevronDown/>}</button>
  </div>
  {open&&visibleRibbon()}
 </section>}
 <main className="ps-canvas">
 <div className="ps-info">
 {measureHint&&<output style={{position:"fixed",top:"48%",left:"50%",transform:"translate(-50%,-50%)",pointerEvents:"none",background:"#102b4e",color:"white",fontWeight:700,padding:"5px 12px",borderRadius:20,zIndex:80}}>{measureHint}</output>}
 <button onClick={()=>nav("العرض والمعاينة","بيانات المعاينة")}>{doc.id==="demo"?"بيانات تجريبية":doc.label}<ChevronDown/></button>
 {!preview&&<button onClick={()=>enterZone(zone||zones[1])}>{zone||"مناطق الصفحة"}</button>}
 {contextual&&box&&!["تنسيق الخلية","تنسيق الصف","تنسيق العمود"].includes(context)&&open&&!preview?
  <div className="ps-jump">
   {textOnly&&ids.length===1&&<button onClick={()=>revealGroup("المحتوى")}>المحتوى</button>}
   <button onClick={()=>revealGroup("تحريك")}><Move/>الموقع والحجم</button>
  </div>:<span dir="ltr">{width} × {paper?.height.toFixed(1)} mm</span>}
 <button aria-label="تبديل ملء الشاشة" onClick={()=>maximize(!full)}>{full?<Minimize2/>:<Maximize2/>}</button>
 </div>
 <PageReader studio area={area} count={result.pages.length} index={pageNo} change={flip} zoom={zoom} touch={touch} endTouch={()=>pinch.current=0} dismiss={dismiss}>
 {(i,near)=>i!==pageNo?<div className="ps-paper" style={{width:zoom+"%",maxWidth:Math.max(290,width*3.9)*zoom/100,aspectRatio:width+"/"+result.pages[i].height}}>
   {near&&<Sheet d={displayed} page={result.pages[i]} settings={settings} index={i} count={result.pages.length}/>}
 </div>:paper&&<div onPointerUpCapture={e=>{
  if(e.pointerType!=="touch"||preview||!e.isPrimary||(e.target as Element).closest("input,textarea,button:not(.ps-hit)"))return;
  const prev=lastTap.current;
  lastTap.current={at:e.timeStamp,x:e.clientX,y:e.clientY};
  if(prev.at&&e.timeStamp-prev.at<360&&Math.hypot(prev.x-e.clientX,prev.y-e.clientY)<16){
   const rect=e.currentTarget.getBoundingClientRect(),y=(e.clientY-rect.top)*paper.height/rect.height;
   const [,a,b]=zoneBounds(d,paper);
   if(y<a||y>b||!(e.target as Element).closest(".ps-hit")){
    lastTap.current.at=0;suppress.current=true;setTimeout(()=>suppress.current=false,250);
    enterZone(y<a?zones[0]:y>b?zones[2]:zones[1])
   }
  }
 }} onDoubleClick={e=>{
  if(preview||suppress.current||(e.target as Element).closest("textarea,input"))return;
  const rect=e.currentTarget.getBoundingClientRect(),y=(e.clientY-rect.top)*paper.height/rect.height;
  const [,a,b]=zoneBounds(d,paper);
  if(y>=a&&y<=b&&(e.target as Element).closest(".ps-hit"))return;
  enterZone(y<a?zones[0]:y>b?zones[2]:zones[1])
 }} onClick={e=>{if(!(e.target as Element).closest?.("button")&&!suppress.current)dismiss()}} className={"ps-paper "+(ruler&&!preview?"ps-ruler":"")} style={{width:zoom+"%",maxWidth:Math.max(290,width*3.9)*zoom/100,aspectRatio:width+"/"+paper.height}}>
 <Sheet live={!!tint} d={displayed} page={paper} settings={settings} index={pageNo} count={result.pages.length}/>
 {!preview&&<>
 {d.sections&&zone&&<ZoneGuides p={paper} d={d} active={zone} enter={enterZone} resize={patch}/>}
 {d.blocks.length===0&&<button className="ps-empty" onClick={()=>{nav("إدراج")}}><Plus/> إضافة أول عنصر</button>}
 {safe&&<div className="ps-guide" style={{top:d.top/paper.height*100+"%",bottom:d.bottom/paper.height*100+"%",left:d.left/width*100+"%",right:d.right/width*100+"%"}}/>}
 {snap&&<div className="ps-grid" style={{backgroundSize:200/width+"% "+200/paper.height+"%"}}/>}
 {paper.boxes.map((q,i)=>{
   const {b,x,y,w,h,index,pos:slot,row:line,receipt}=q;
   if(receipt){
     const selectedPart=!!receiptSelection&&receiptSelection.part===receipt.part&&receiptSelection.field===receipt.field;
     const style={top:y/paper.height*100+"%",left:x/width*100+"%",width:w/width*100+"%",height:h/paper.height*100+"%"};
     return <button key={i} type="button" data-receipt-part={receipt.part} data-receipt-field={receipt.field||""} aria-label={receipt.field?(receipt.part==="label"?"عنوان ":"قيمة ")+receipt.field:"تحرير تصميم التسديد"} className={"ps-hit "+(selectedPart?"ps-receipt-picked":"")} style={style} onClick={e=>{e.stopPropagation();openReceiptEditor({part:receipt.part,field:receipt.field,instance:receipt.instance})}}/>
   }
   const a=d.blocks.find((a:Block)=>a.id===b.id);if(!a)return null;
   if(a.type==="text"&&writing===a.id&&ids.includes(a.id)&&!a.locked)return <textarea key={a.id} autoFocus aria-label="تحرير النص مباشرة" defaultValue={a.text} dir={a.dir==="ltr"?"ltr":"rtl"}
    style={{position:"absolute",zIndex:8,top:y/paper.height*100+"%",left:x/width*100+"%",width:w/width*100+"%",height:h/paper.height*100+"%",minHeight:44,fontSize:16,fontFamily:a.font||d.font,color:"#17283a",background:"white",border:"2px solid #2563eb",userSelect:"text"}}
    onClick={e=>e.stopPropagation()} onBlur={e=>{if(e.currentTarget.value!==a.text)update({text:e.currentTarget.value},[a.id]);write("")}}
    onKeyDown={e=>{if(e.key==="Escape"){e.currentTarget.value=a.text;e.currentTarget.blur()}else if(e.key==="Enter"&&!e.shiftKey)e.currentTarget.blur()}}/>;
   const on=ids.includes(b.id)&&(!isTable||ids.length>1||!contextual);
   return <React.Fragment key={i}><button type="button" aria-label={kinds[b.type]+" "+b.text} className={"ps-hit "+(on?"ps-picked":"")+(a.locked||multi?" ps-fixed":"")} style={{touchAction:index!=null?"pan-x pan-y":undefined,outline:mesh&&index!=null&&!on?"1px dashed #64748b80":undefined,top:y/paper.height*100+"%",left:x/width*100+"%",width:w/width*100+"%",height:h/paper.height*100+"%",transform:b.angle?"rotate("+b.angle+"deg)":""}}
   onDoubleClick={e=>{if(!multi&&!a.locked&&a.id===selected?.id&&!suppress.current){e.stopPropagation();board.current?.querySelector<HTMLButtonElement>('.ps-cloud button[aria-label="تحرير"]')?.click()}}}
   onContextMenu={e=>e.preventDefault()}
   onPointerDown={e=>{startHold(e,a);if(!tables.includes(a.type))drag(e,a)}}
   onPointerMove={e=>{if(hold.current&&Math.hypot(e.clientX-hold.current.x,e.clientY-hold.current.y)>5)cancelHold()}}
   onPointerLeave={cancelHold} onPointerCancel={()=>{cancelHold();suppress.current=false}}
   onPointerUp={()=>{cancelHold();if(suppress.current)setTimeout(()=>suppress.current=false,250)}} onClick={()=>{if(!suppress.current){if(on&&!multi&&!a.locked&&a.type==="text")write(a.id);else choose(a,index,line)}}}/>
   </React.Fragment>
 })}
 {receiptSelection?.field&&d.settlementDesign&&(()=>{
   const matches=paper.boxes.filter(v=>v.receipt?.field===receiptSelection.field&&v.receipt.part===receiptSelection.part);
   const q=matches.find(v=>v.receipt?.instance===receiptSelection.instance)||matches[0];
   if(!q)return null;
   const band=paper.boxes.find(v=>v.receipt?.instance===q.receipt?.instance&&v.receipt?.part==="background"&&v.b.type!=="image");
   if(!band)return null;
   const free=d.settlementDesign.mode==="تصميم حر",vertical=d.settlementDesign.mode==="جدول عمودي";
   const handle=(action:"move"|"width"|"height",px:number,py:number,label:string)=><button key={action} type="button" className={"receipt-handle receipt-"+action} aria-label={label} style={{left:px/width*100+"%",top:py/paper.height*100+"%"}} onClick={e=>e.stopPropagation()}
     onPointerDown={e=>startReceiptDrag(e,q,action,band)} onPointerMove={moveReceiptDrag} onPointerUp={e=>finishReceiptDrag(e)} onPointerCancel={e=>finishReceiptDrag(e,true)}>{action==="move"?<Move size={14}/>:action==="width"?"↔":"↕"}</button>;
   const widthAtRight=free||vertical&&(d.settlementDesign.valueFirst?q.receipt?.part==="label":q.receipt?.part==="value");
   // Keep the two grips on opposite edges, otherwise a compact mobile row's
   // height grip can cover the width grip and intercept the drag.
   return <>{free&&handle("move",q.x+q.w/2,Math.max(0,q.y-5),"تحريك حقل التسديد")}
   {(free||!vertical||d.settlementDesign.showLabels)&&handle("width",widthAtRight?q.x+q.w:q.x,q.y+q.h/2,"تغيير عرض حقل التسديد")}
   {handle("height",widthAtRight?q.x+Math.min(q.w/5,4):q.x+q.w-Math.min(q.w/5,4),q.y+q.h,"تغيير ارتفاع حقل التسديد")}</>
 })()}
 {selected&&box&&!multi&&(!isTable||ids.length>1)&&!["تنسيق الخلية","تنسيق الصف","تنسيق العمود"].includes(contextual?context:"")&&<div className="ps-outline" style={{left:100*box.x/width+"%",top:100*box.y/paper.height+"%",width:100*box.w/width+"%",height:100*box.h/paper.height+"%",transform:"rotate("+(ids.length===1?selected.angle:0)+"deg)"}}>
  <button className="ps-move" aria-label="تحريك المحدد" onPointerDown={e=>drag(e,d.blocks.find(a=>a.id===current[0])!)}><Move/></button>
  {ids.length===1&&!isTable&&<>
   {handles.map((dir,i)=><button key={dir} aria-label={"تغيير الحجم "+dir} className="ps-handle" style={{left:[0,50,100,100,100,50,0,0][i]+"%",top:[0,0,0,50,100,100,100,50][i]+"%",cursor:dir+"-resize"}} onPointerDown={e=>drag(e,selected,dir)}/>)}
   <button aria-label="تدوير المحدد" className="ps-spin" onPointerDown={e=>drag(e,selected,"rotate")}><RotateCw/></button>
  </>}
 </div>}
 {contextual&&isTable&&selected&&!multi&&!selected.locked&&ids.length===1&&<TableHandles b={selected} paper={paper} row={row} col={col} pen={pen} previewSize={patch=>{
    if(!patch){tryTint(null);return}
    const next={...d,blocks:d.blocks.map(a=>a.id===selected.id?{...a,...patch}:a)};
    try{if(plan(next,doc,settings).pages[pageNo])tryTint(next)}catch{}
   }} hint={showMeasure} apply={v=>{
    if(v.columns||v.rowSizes||v.headerHeight){
     const next={...d,blocks:d.blocks.map(a=>a.id===selected.id?{...a,...v}:a)};
     try{plan(next,doc,settings)}catch{status("الحجم أكبر من المساحة المتاحة للجدول");return}
    }
    update(v)
   }} mode={open?mode:""} scope={scope} region={region} resizing={open&&context==="تخطيط الجدول"} move={e=>drag(e,selected)} range={(a,b,axis)=>{
    const next=selectCells(a,b,axis,firstRow);
    setScope(axis==="خلية"&&a!==b?"نطاق":axis);setRow(a.row!);pickCol(a.index!);setExtent(next);
   }}/>}
 {ghost&&<div className="ps-ghost" style={{left:100*ghost.x/width+"%",top:100*ghost.y/paper.height+"%",width:100*ghost.w/width+"%",height:100*ghost.h/paper.height+"%",transform:"rotate("+(ghost.angle??0)+"deg)"}}/>}
 {guides.map((v,i)=><i key={i} className="ps-snap" style={i?{top:v*100/paper.height+"%",height:1,width:"100%",left:0}:{left:v*100/width+"%",width:1,height:"100%",top:0}}/>)}
 </>}
 </div>}
 </PageReader>
 <footer className="ps-strip">{!preview&&<button aria-label="طي أو فتح الأدوات" onClick={()=>{setMode("");expand(!open)}}>{open?<ChevronDown/>:<ChevronUp/>}</button>}
 {button("−",()=>scale(limit(zoom-15,25,300)))}{button(Math.round(zoom)+"%",()=>scale(100))}{button("+",()=>scale(limit(zoom+15,25,300)))}
 {preview&&button("العودة للتحرير",()=>view(false))}</footer>
 </main>

 </div>
 {receiptGallery&&<ReceiptPresetGallery d={d} settings={settings} close={()=>showReceiptGallery(false)} apply={id=>{
   changeReceipt(applyReceiptPreset(d.settlementDesign||defaultReceiptDesign(d),id));select([]);setZone(null);multiple(false);
   setPanel("detail");setReceiptSelection({part:"background"});setReceiptTab("التخطيط");expand(true);view(false);
 }}/>}
 {confirm&&<div className="ps-shade"><div role="dialog" aria-modal="true"><p>{confirm.msg}</p>{button("متابعة",()=>{ask(null);confirm.fn()})}{button("إلغاء",()=>ask(null))}</div></div>}
 </section>;
 return full?createPortal(screen,document.body):screen
}
