import {createPortal} from "react-dom";
import Toolbox,{Rail,icons} from "./Toolbox";
type Panel="main"|"add"|"look"|"layers"|"all"|"detail";
import React,{useEffect,useRef,useState} from "react";
import {Undo2,Redo2,Save,Eye,FileText,ImagePlus,Table2,Receipt,User,Type,Braces,QrCode,PenLine,EyeOff,Lock,Unlock,LayoutGrid,Plus,Palette,Layers,Search,ChevronUp,ChevronDown,Printer,X,Maximize2,Minimize2} from "lucide-react";
import {block,column,dimensions,fonts,kinds,palettes,papers,parseDesign,preset,resize,sample,uid,values,type Block,type Design,type Doc,type ElementKind} from "./model";
import {tables,source,type Paper} from "./layout";
import {download,output,paint,plan,readImage,type Output} from "./paint";
import {tabNames,tabs,type Tab} from "./tabs";
import type {SystemSettings} from "../types";
import type {PrintKind} from "../lib/templatePrintData";
import {defaultPrintTemplate,type PrintTemplate} from "../lib/documentTemplates";
import "./studio.css";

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
function initialDesign(t:PrintTemplate,k:PrintKind){
 if(t.design)return t.design;
 const d=preset(k,t.color==="green"?"زمرد":t.color==="gray"?"كلاسيكي":"ماستر");
 if(t.title)d.blocks.find(b=>b.heading)!.text=t.title+" {{الرقم}}";
 if(t.footer)d.blocks.at(-1)!.text=t.footer;
 if(!t.contact)d.blocks=d.blocks.filter(b=>!b.text.includes("هاتف المؤسسة"));
 if(t.compact)d.blocks=d.blocks.map(b=>({...b,gap:1,row:6,pad:.5,size:Math.min(10,b.size)}));
 return d
}
function picture(src:string,alt:string){return src?<img src={src} alt={alt}/>:null}
export function Sheet({d,settings,page,index,count}: {d:Design;settings:SystemSettings;page:Paper;index:number;count:number}){
 const ref=useRef<HTMLCanvasElement>(null),[err,fail]=useState("");
 useEffect(()=>{let alive=true;
 const timer=setTimeout(()=>{document.fonts.ready.then(()=>paint(d,page,settings,index,count)).then(c=>{
   const target=ref.current;if(!target||!alive)return;
   target.width=c.width;target.height=c.height;target.getContext("2d")!.drawImage(c,0,0);fail("")
 }).catch(e=>{if(alive)fail(String(e))})},40);
 return ()=>{alive=false;clearTimeout(timer)}
 },[page,d,settings,index,count]);
 return <><canvas ref={ref} style={{width:"100%",height:"100%",display:"block"}}/>{err&&<strong className="ps-error">{err}</strong>}</>
}
export default function Studio({kind,settings,account,initial,documents,docId,close,save}:Props){
 const saved=settings.documentTemplates?.print||[],key="master-studio:"+JSON.stringify([account||"local",kind]);
 const [t,setT]=useState(initial),[d,set]=useState<Design>(()=>initialDesign(initial,kind));
 const [tab,main]=useState<Tab>("ملف"),[sub,section]=useState(initial.id?"الحفظ":"جديد");
 const [ids,select]=useState<string[]>([]),[multi,multiple]=useState(false),[col,pickCol]=useState(0);
 const [docKey,pickDoc]=useState(docId||"demo"),[zoom,scale]=useState(100),[page,flip]=useState(0);
 const [open,expand]=useState(true),[preview,view]=useState(false),[full,maximize]=useState(true);
 const [panel,setPanel]=useState<Panel>("main"),[query,setQuery]=useState("");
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
 const [textCode,code]=useState("");
 const [index,height]=useState(0);
 useEffect(()=>{document.fonts.ready.then(()=>height(1))},[]);
 const doc:Doc=React.useMemo(()=>documents.find(r=>r.id===docKey)||sample(docKey==="long"?100:docKey==="one"?1:3),[documents,docKey]);
 const data=values(doc,settings);
 const selected:Block|undefined=d.blocks.find((b:Block)=>b.id===ids[0]);
 const isTable=selected&&tables.includes(selected.type);
 const [width,paperH]=dimensions(d),inside=width-d.left-d.right;
 const result:{pages:Paper[];warnings:string[]}=React.useMemo(()=>{try{return plan(d,doc,settings)}catch(e){return {pages:[],warnings:[String(e)]}}},[d,doc,settings,index]);
 const pageNo=Math.min(page,Math.max(0,result.pages.length-1)),paper=result.pages[pageNo];
 function local(k:string,v:string){try{localStorage.setItem(key+k,v);return true}catch{status("مساحة الجهاز غير كافية لحفظ النسخة المحلية");return false}}
 useEffect(()=>{
   if(!dirty)return;
   const timer=setTimeout(()=>{const raw=JSON.stringify({t:{...t,design:undefined},design:d});if(local(":draft",raw))setDraft(raw)},600);
   return ()=>clearTimeout(timer)
 },[d,t,dirty]);
 function change(next:Design){
  undo.current=[...undo.current.slice(-39),d];redo.current=[];set(next);mark(true);status("")
 }
 function moveHistory(back=true){
  const a=back?undo:redo,b=back?redo:undo,v=a.current.pop();if(v){b.current.push(d);set(v);mark(true)}
 }
 function patch(x:Partial<Design>){change({...d,...x})}
 function update(x:Partial<Block>,target=ids){
  patch({blocks:d.blocks.map((b:Block)=>target.includes(b.id)&&(!b.locked||"locked" in x||"hidden" in x)?{...b,...x}:b)})
 }
 function nav(name:Tab,part=tabs[name][0]){
  setPanel("detail");main(name);section(part);expand(true);view(false);
  multiple(false);
 }
 function choose(b:Block,columnIndex?:number){
  pickCol(columnIndex??0);
  if(multi){select(ids.includes(b.id)?ids.filter((id:string)=>id!==b.id):[b.id,...ids]);return}
  select(b.group?d.blocks.filter((x:Block)=>x.group===b.group).map((x:Block)=>x.id):[b.id]);
  if(b.locked)nav("الترتيب والطبقات","قفل وإخفاء");
  else if(b.type==="totals")nav("الإجماليات","نمط العرض");
  else if(tables.includes(b.type))nav("الجداول",columnIndex===undefined?"إنشاء الجدول":"الأعمدة");
  else if(["text","field"].includes(b.type))nav("التنسيق","الخط");
  else if(["stamp","signature","logo","image"].includes(b.type))nav("إدراج","الصور");
  else nav("الترتيب والطبقات","الموقع والأبعاد")
 }
 function chooseAfterInsert(b:Block){
  select([b.id]);
  if(tables.includes(b.type))nav("الجداول","الأعمدة");
  else if(b.type==="text"||b.type==="field")nav("التنسيق","الخط");
  else if(["stamp","signature","logo","image"].includes(b.type))nav("إدراج","الصور");
  else if(b.type==="break")setPanel("layers");
  else nav("الترتيب والطبقات","الموقع والأبعاد")
 }
 function add(type:ElementKind,text="",extra:Partial<Block>={}){
  const b={...block(type,text),...extra};const blocks=[...d.blocks,b];
  patch({blocks});multiple(false);chooseAfterInsert(b);pickCol(0);
  try{const p=plan({...d,blocks},doc,settings).pages;const at=p.findIndex(q=>q.boxes.some(r=>r.b.id===b.id));flip(at<0?p.length-1:at)}catch{}
 }
 function replace(next:Design,meta:PrintTemplate){
  const action=()=>{change(next);setT(meta);flip(0);select([]);multiple(false);nav("ملف","الحفظ")};
  if(dirty)ask({msg:"استبدال التصميم الحالي؟ يمكنك التراجع عن تغييرات الورقة.",fn:action});else action()
 }
 async function run(f:()=>Promise<unknown>){if(busy)return;lock(true);status("");try{await f()}catch(e){status(e instanceof Error?e.message:String(e))}finally{lock(false)}}
 async function commit(asCopy=false){
  const name=t.name.trim();if(!name)throw Error("أدخل اسم القالب من ملف ← الحفظ");
  if(!result.pages.length)throw Error(result.warnings[0]||"راجع أبعاد الورقة");
  const existing=saved.find(x=>x.id===t.id);
  const item:PrintTemplate={...t,name,id:asCopy?uid():t.id||uid(),documentKind:kind,design:parseDesign(JSON.stringify(d)),isDefault:!asCopy&&!!t.isDefault};
  const next=[...saved.filter(x=>x.id!==item.id).map(x=>item.isDefault&&x.documentKind===kind?{...x,isDefault:false}:x),item];
  if(next.length>30||new Blob([JSON.stringify({...settings,documentTemplates:{...settings.documentTemplates,print:next}})]).size>850000)throw Error("قلّل حجم الصور أو عدد القوالب قبل الحفظ");
  const state=await save(next);
  const old=existing?.design&& !asCopy?[{name:existing.name,at:new Date().toLocaleString("ar-IQ"),design:existing.design},...versions].slice(0,6):versions;
  setT(item);mark(false);setDraft(null);localStorage.removeItem(key+":draft");status(state==="pending"?"حُفظ محلياً والمزامنة معلّقة":"تم حفظ "+name);
  if(local(":history",JSON.stringify(old)))history(old)
 }
 const print=(mode:Output,test=false)=>run(()=>output(d,test?sample():doc,settings,mode,range,copies));
 const button=(label:string,fn:()=>unknown,active=false,disabled=false)=><button key={label} disabled={disabled||busy} type="button" className={active?"ps-on":""} onClick={()=>void fn()}>{label}</button>;
 const toggle=(label:string,v:boolean,fn:(b:boolean)=>void)=><label key={label}><input type="checkbox" checked={!!v} onChange={e=>fn(e.target.checked)}/>{label}</label>;
 const list=(label:string,v:string,items:string[],fn:(s:string)=>void)=><label key={label}>{label}<select value={v} onChange={e=>fn(e.target.value)}>{items.map(x=><option key={x} value={x}>{x||"تلقائي"}</option>)}</select></label>;
 const input=(label:string,v:string,fn:(s:string)=>void)=><label key={label}>{label}<input value={v} onChange={e=>fn(e.target.value)}/></label>;
 const num=(label:string,v:number,fn:(n:number)=>void,min=0,max=500,step=.5)=><label key={label}>{label}<NumberTool v={v} min={min} max={max} step={step} fn={fn}/></label>;
 const color=(label:string,v:string,fn:(s:string)=>void)=><label key={label}>{label}<input type="color" value={v||d.accent} onChange={e=>fn(e.target.value)}/></label>;
 const upload=(label:string,fn:(s:string)=>void,json=false)=><label key={label} className="ps-file">{label}<input type="file" accept={json?".json":"image/png,image/jpeg,image/webp"} onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void run(async()=>{if(f.size>8000000)throw Error("حجم الملف كبير");fn(json?await f.text():await readImage(f))})}}/></label>;
 const factor=({mm:1,cm:10,inch:25.4,px:25.4/96} as Record<string,number>)[unit];
 const dim=(label:string,k:keyof Design,min=0,max=100)=>num(label+" "+unit,Number(d[k])/factor,n=>patch({[k]:n*factor}),min/factor,max/factor,1/factor);
 const dp=(label:string,k:keyof Design)=>toggle(label,!!d[k],v=>patch({[k]:v}));
 const dc=(label:string,k:keyof Design)=>color(label,String(d[k]),v=>patch({[k]:v}));
 const bn=(label:string,k:keyof Block,min=0,max=100,step=.5)=>num(label,Number(selected?.[k]||0),v=>update({[k]:v}),min,max,step);
 const bc=(label:string,k:keyof Block)=>color(label,String(selected?.[k]||""),v=>update({[k]:v}));
 const bp=(label:string,k:keyof Block)=>toggle(label,!!selected?.[k],v=>update({[k]:v}));
 const fields=(names:string[])=>names.map(k=>button(k,()=>add("field",k,{prefix:k+" — "}),false,!(k in data)));
 const insert=(type:ElementKind,name=kinds[type],text="",opts:Partial<Block>={})=>button(name,()=>add(type,text,opts));
 const position=selected&&<>
   {bn("العرض %","w",1)}{bn("الإزاحة من اليسار","x",-inside,inside)}
   {!isTable&&<>{bn("الارتفاع","h",1,500)}{bn("الدوران","angle",-180,180)}
   <select value={selected.placement} onChange={e=>update({placement:e.target.value})}><option value="flow">متدفق</option><option value="fixed">ثابت من الأعلى</option><option value="footer">ثابت من الأسفل</option></select>
   {selected.placement!=="flow"&&<>{bn("الإزاحة الرأسية","y",-50,paperH)}{list("الظهور",selected.repeat,["الأولى","الكل","الأخيرة","محددة"],repeat=>update({repeat}))}{selected.repeat==="محددة"&&bn("صفحة","page",1,250,1)}</>}</>}
   {bn("مسافة بعده","gap")}</>;
 const fieldEdit=selected&&<>
   {selected.type==="text"?<label>المحتوى<textarea value={selected.text} onChange={e=>update({text:e.target.value})}/></label>:input(selected.type==="field"?"اسم الحقل":"المحتوى",selected.text,text=>update({text}))}
   {input("قبل",selected.prefix,prefix=>update({prefix}))}{input("بعد",selected.suffix,suffix=>update({suffix}))}
   {list("إدراج قيمة","",["",...Object.keys(data)],v=>v&&update({text:selected.type==="field"?v:selected.text+"{{"+v+"}}"}))}
 </>;
 const formatting=selected&&<>{list("الخط",selected.font,["",...fonts],font=>update({font}))}{bn("حجم الخط","size",4,100)}{bc("لون الخط","color")}{bp("عريض","bold")}{bp("مائل","italic")}{bp("تسطير","underline")}{bp("شطب","strike")}</>;
 const looks=<>{bc("الخلفية","bg")}{bc("الحدود","stroke")}{bn("السماكة","line",.05,5,.1)}{bn("الزوايا","radius")}{bn("الشفافية","opacity",0,1,.05)}{bp("ظل","shadow")}{button("شفاف",()=>update({bg:"",stroke:"",heading:false}))}</>;
 const align=selected&&<>{["يمين","وسط","يسار"].map((k,i)=>button(k,()=>update({align:["right","center","left"][i]})))}{list("الاتجاه",selected.dir,["rtl","ltr"],dir=>update({dir}))}<select value={selected.vertical} onChange={e=>update({vertical:e.target.value})}><option value="top">أعلى</option><option value="middle">وسط</option><option value="bottom">أسفل</option></select></>;
 const need=<>{button("اختيار عنصر من القائمة",()=>dockTo("layers"))}{button("إضافة عنصر جديد",()=>dockTo("add"))}</>;
 function reorder(offset:number){
  if(!selected||selected.locked)return;
  const arr=[...d.blocks],i=arr.indexOf(selected);arr.splice(i,1);arr.splice(limit(i+offset,0,arr.length),0,selected);patch({blocks:arr})
 }
 const layerTools=<>{button("تقديم",()=>reorder(1))}{button("تأخير",()=>reorder(-1))}{button("للمقدمة",()=>reorder(999))}{button("للخلف",()=>reorder(-999))}</>;
 function tableTools(){
   if((!selected||!isTable)&&sub!=="إنشاء الجدول")return <><span>اختر الجدول الذي تريد تعديله</span>{d.blocks.filter(a=>tables.includes(a.type)).map((a,i)=>button(kinds[a.type]+" "+(i+1),()=>{select([a.id]);pickCol(0);locate(a)}))}{button("إضافة جدول",()=>nav("الجداول"))}</>;
   if(!selected||!isTable||sub==="إنشاء الجدول")return <>{insert("table")}{insert("custom","جدول مخصص","البيان|القيمة\nنص|100")}{insert("payments")}{insert("plan")}{insert("totals")}</>;
   const a=selected,src=source(a,doc),idx=Math.min(col,Math.max(0,src.headers.length-1));
   const columnData={...column(),...a.columns[idx]};
   const changeCol=(x:Partial<typeof columnData>)=>update({columns:{...a.columns,[idx]:{...columnData,...x}}});
   const picker=<select aria-label="العمود" value={idx} onChange={e=>pickCol(+e.target.value)}>{src.headers.map((v,i)=><option key={i} value={i}>{v}</option>)}</select>;
   const order=src.headers.map((_,i)=>i).sort((i,j)=>{const rank=(k:number)=>a.columns[k]?.order>=0?a.columns[k].order:k;return rank(i)-rank(j)});
   const moveColumn=(delta:number)=>{
     const at=order.indexOf(idx);if(at<0||!order.includes(at+delta))return;
     order.splice(at,1);order.splice(at+delta,0,idx);
     update({columns:Object.fromEntries(order.map((k,order)=>[k,{...column(),...a.columns[k],order}]))})
   };
   const extras=a.type==="table"&&["التسلسل",...(doc.extra?.headers||[])].map(k=>{
     const active=a.only.split("|").filter(Boolean);
     return toggle(k,active.includes(k),v=>{
      const before=source(a,doc).headers,only=(v?[...active,k]:active.filter(n=>n!==k)).join("|");
      const after=source({...a,only},doc).headers;
      const cols=Object.fromEntries(after.map((label,j)=>[j,a.columns[before.indexOf(label)]||column()]));
      pickCol(Math.max(0,after.indexOf(k)));update({only,columns:cols})
     })
   });
   const custom=a.type==="custom"&&<label>افصل الأعمدة بـ | والصفوف بسطر جديد<textarea value={a.text} onChange={e=>update({text:e.target.value})}/></label>;
   switch(sub){
    case "الأعمدة":case "ربط البيانات":return <>{picker}{input("العنوان",columnData.label,v=>changeCol({label:v}))}{button("تحريك يمين",()=>moveColumn(-1),false,order.indexOf(idx)<=0)}{button("تحريك يسار",()=>moveColumn(1),false,order.indexOf(idx)>=order.length-1)}{extras}{num("العرض النسبي",columnData.width,v=>changeCol({width:v}),.1,30,.1)}{toggle("إخفاء",columnData.hidden,v=>changeCol({hidden:v}))}{custom}</>;
    case "الصفوف":return <>{bn("الارتفاع","row",2)}{bn("أقل عدد","minimum",0,200,1)}{custom}</>;
    case "الخلايا":return <>{picker}{bn("الحشو","pad",0,12)}{list("محاذاة",columnData.align,["right","center","left"],align=>changeCol({align}))}{custom}{custom&&input("دمج (صف، عمود، عدد) 1,1,2",a.merge,v=>update({merge:v}))}</>;
    case "رأس الجدول":return <>{bp("إظهار الرأس","header")}{bc("لون الرأس","headColor")}{bn("الارتفاع","headerHeight",2)}{bp("تكرار","repeatHeader")}</>;
    case "حدود الجدول":return <>{list("الحدود",a.rules,["كاملة","أفقية","عمودية","بدون"],rules=>update({rules}))}{bc("اللون","stroke")}{bn("السماكة","line",.1,4,.1)}</>;
    case "ألوان الجدول":return <>{bp("صفوف متناوبة","stripes")}{bc("لون الصفوف","stripeColor")}{bc("الرأس","headColor")}{picker}{color("خلفية العمود",columnData.fill,fill=>changeCol({fill}))}</>;
    case "تمدد الجدول":return <>{bp("التفاف النص","wrap")}{bn("ارتفاع الصف","row",1)}{position}</>;
    case "تعدد الصفحات":return <>{bp("تكرار العناوين","repeatHeader")}{dp("ترحيل مجموع العمود الأخير","carry")}</>;
    default:return <>{picker}{color("لون العمود",columnData.color,color=>changeCol({color}))}{num("خط العمود، 0 تلقائي",columnData.size,size=>changeCol({size}),0,50,1)}{toggle("عريض",columnData.bold,bold=>changeCol({bold}))}{custom}{formatting}</>
   }
 }
 const picker=<><input placeholder="بحث في المستندات" value={filter} onChange={e=>search(e.target.value)}/>
 <select value={docKey} onChange={e=>{pickDoc(e.target.value);flip(0)}}>
   <option value="demo">مثال · 3 بنود</option><option value="one">مثال · بند</option><option value="long">مثال · 100 بند</option>
   {documents.filter(r=>r.id===docKey||r.label.includes(filter)).map(r=><option key={r.id} value={r.id}>{r.label}</option>)}</select></>;
 const meta=(x:Partial<PrintTemplate>)=>{setT({...t,...x});mark(true)};
 const defaults=toggle("الافتراضي لهذا النوع",!!t.isDefault,isDefault=>meta({isDefault}));
 const logo=d.blocks.find(b=>b.type==="logo");
 function putLogo(src:string){
  multiple(false);
  if(logo){
   if(logo.locked){select([logo.id]);nav("الترتيب والطبقات","قفل وإخفاء");status("افتح قفل الشعار أولاً");return}
   update({src,hidden:false},[logo.id]);select([logo.id])
  }else{
   const b={...block("logo"),src,h:20,align:"center"};
   patch({blocks:[b,...d.blocks]});select([b.id])
  }
  flip(0);nav("رأس المستند","الشعار");
  requestAnimationFrame(()=>area.current?.scrollTo?.(0,0))
 }
 const logoUpload=upload(logo?.src||logo&&settings.logoUrl?"تبديل الشعار":"رفع الشعار",putLogo);
 const imageTools=<>{logoUpload}{(["image","signature","stamp"] as const).map(k=>upload("رفع "+kinds[k],src=>add(k,"",{src,h:25,w:35})))}
   {selected&&["logo","image","signature","stamp"].includes(selected.type)&&<>{upload("استبدال الصورة",src=>update({src}))}{list("تخطيط",selected.fit,["احتواء","تمديد","تكرار"],fit=>update({fit}))}{position}{bn("الشفافية","opacity",0,1,.05)}</>}</>;
 const flow=<>{position}{selected&&<>{bp("التفاف النص","wrap")}{bn("المسافة بين الأسطر","spacing",.9,4,.1)}</>}</>;
 function applyColor(v:string,ink=false){
  patch({accent:v,ink,blocks:d.blocks.map(a=>({...a,color:a.color===d.accent?v:a.color,headColor:a.headColor===d.accent?v:a.headColor}))})
 }
 const controls=()=>{
 const n=tabNames.indexOf(tab),i=tabs[tab as Tab].indexOf(sub);
 if(n===0){
   if(i===0)return <>{["فارغ",...Object.keys(palettes),"حراري 58","حراري 80"].map(name=>button(name,()=>replace(preset(kind,name),{...defaultPrintTemplate,name:"تصميم "+name})))}</>;
   if(i===1)return <>{saved.filter(x=>!x.documentKind||x.documentKind===kind).map(x=>button(x.name,()=>replace(initialDesign(x,kind),x),x.id===t.id))}{!saved.length&&"لا توجد قوالب محفوظة"}</>;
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
   return <>{dp("ترقيم الصفحات","pageNumbers")}{dp("ترحيل المجموع","carry")}{dim("مساحة الرأس","head")}{dim("مساحة التذييل","footer")}</>
 }
 if(n===2){
   if(i===5)return <>{dc("اللون","background")}{dc("التدرج","gradient")}{upload("صورة الورقة",picture=>patch({picture}))}{list("الوضع",d.pictureFit,["تمديد","احتواء","تكرار"],pictureFit=>patch({pictureFit}))}{num("الشفافية",d.pictureAlpha,v=>patch({pictureAlpha:v}),0,1,.05)}{dp("الأولى فقط","firstBg")}{dp("توفير الحبر","ink")}{button("مسح الخلفية",()=>patch({picture:"",gradient:"",background:"#ffffff"}))}</>;
   if(i===6)return <>{input("النص",d.watermark,v=>patch({watermark:v,waterImage:""}))}{upload("صورة العلامة",waterImage=>patch({waterImage}))}{num("الدوران",d.waterAngle,v=>patch({waterAngle:v}),-180,180)}{num("الشفافية",d.waterOpacity,v=>patch({waterOpacity:v}),0,1,.01)}{num("الحجم",d.waterSize,v=>patch({waterSize:v}),4,150)}{dp("فوق المحتوى","waterFront")}{button("مسح العلامة",()=>patch({waterImage:"",watermark:""}))}</>;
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
  if(i===7)return <>{button("نسخ التنسيق",()=>copyStyle(Object.fromEntries(["size","font","color","bold","italic","underline","strike","bg","stroke","radius","align","opacity"].map(k=>[k,selected[k as keyof Block]]))))}{button("لصق",()=>update(style),false,!Object.keys(style).length)}{button("مسح",()=>update({font:"",color:"",bold:false,italic:false,underline:false,strike:false,bg:"",stroke:"",size:11,opacity:1}))}</>;
  return <>{fieldEdit}{formatting}</>
 }
 if(n===5){
   if(i===0)return <>{logoUpload}{!!settings.logoUrl&&button("شعار المؤسسة",()=>putLogo(""))}
    {logo&&button(logo.hidden?"إظهار الشعار":"إخفاء الشعار",()=>update({hidden:!logo.hidden},[logo.id]))}
    {logo&&button("تعديل الحجم والموقع",()=>{multiple(false);select([logo.id]);nav("الترتيب والطبقات","الموقع والأبعاد")})}
    {logo&&["يمين","وسط","يسار"].map((k,i)=>button(k,()=>update({align:["right","center","left"][i]},[logo.id]),logo.align===["right","center","left"][i]))}</>;
   if(i===5||i===6)return <>{dim("حجز مساحة الرأس","head")}{selected?<>{button("تثبيت كرأس متكرر",()=>update({placement:"fixed",repeat:"الكل"}))}{align}{position}</>:need}</>;
   return <>{fields([[],["المؤسسة","وصف النشاط"],["هاتف المؤسسة","عنوان المؤسسة"],[],["العنوان","الرقم"]][i])}{insert("text","نص "+sub,sub)}{fieldEdit}</>
 }
 if(n===6)return <>{fields([["الطرف","رقم العميل","هاتف العميل","عنوان العميل","الكفيل"],["الطرف","هاتف المورد","عنوان المورد"],["الرقم","التاريخ","الاستحقاق","العنوان"],["حالة السداد","طريقة الدفع","نوع البيع"],["الموظف"],["نقطة البيع","الفرع","المخزن"],Object.keys(data)][i])}{insert("text","نص مخصص",sub)}{fieldEdit}</>;
 if(n===7)return tableTools();
 if(n===8){
   if(i===6)return <>{insert("totals")}{selected?.type==="totals"&&<>{list("النمط",selected.layout,["عمودي","أفقي"],layout=>update({layout}))}{(doc.totals||[]).map(([k])=>toggle(k,!selected.only||selected.only.split("|").includes(k),v=>{const arr=selected.only?selected.only.split("|"):(doc.totals||[]).map(([s])=>s);update({only:v?[...arr,k].join("|"):arr.filter((s:string)=>s!==k).join("|")||"—"})}))}{position}</>}</>;
   if(i===7)return selected?<>{formatting}{looks}</>:need;
   return <>{insert("totals")}{fields([moneyFields,["الخصم","قبل الخصم","الصافي"],["الضريبة","النقل","التوصيل"],["المسدّد","دفعة مقدمة","المتبقي"],["الرصيد السابق","الرصيد الكلي","المتبقي"],["تفقيط الإجمالي","تفقيط المتبقي"]][i])}{i===2&&insert("text","بيان إضافي","ملاحظات التوصيل")}{dp("إخفاء الأصفار","hideZero")}</>
 }
 if(n===9)return <>{i===0?insert("payments"):i<3?insert("plan"):fields(["حالة السداد","عدد الأقساط","المسدّد","المتبقي","الاستحقاق"])}{button("تخصيص الأعمدة",()=>nav("الجداول","الأعمدة"))}{selected&&position}</>;
 if(n===10){
  if(i===2||i===3)return <>{imageTools}{["البائع","المشتري","المحاسب","المستلم"].map(v=>insert("text","توقيع "+v,"توقيع "+v+"  ................"))}</>;
  if(i===5)return <>{dp("رقم الصفحة من الإجمالي","pageNumbers")}{dim("ارتفاع التذييل","footer")}</>;
  if(i===6)return <>{selected&&button("أسفل الصفحة الأخيرة",()=>update({placement:"footer",repeat:"الأخيرة"}))}{position}{dim("مساحة التذييل","footer")}</>;
  return <>{fields(["ملاحظات","الشروط"])}{(settings.documentTemplates?.terms||[]).map(x=>insert("text",x.name,x.body))}{insert("text","نص ثابت","شكراً لتعاملكم معنا")}{fieldEdit}</>
 }
 if(n===11)return <>{Object.entries(palettes).map(([k,v])=>button(k,()=>applyColor(v,k==="اقتصادي"),v===d.accent))}
 {dc("لون الهوية","accent")}{list("الخط العام",d.font,fonts,font=>patch({font}))}{dp("توفير الحبر","ink")}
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
 function drag(e:React.PointerEvent<HTMLButtonElement>,b:Block,handle=false){
   if(multi||b.locked||preview||!e.isPrimary||(!handle&&e.pointerType==="touch"&&!ids.includes(b.id)))return;
   const el=e.currentTarget,ratio=width/el.parentElement!.getBoundingClientRect().width;
   const original=el.style.transform;const startX=e.clientX,startY=e.clientY;el.setPointerCapture(e.pointerId);
   const round=(n:number)=>snap?Math.round(n/2)*2:Math.round(n*10)/10;
   let dx=0,dy=0;
   el.onpointermove=ev=>{
     dx=(ev.clientX-startX)*ratio;dy=(ev.clientY-startY)*ratio;
     el.style.transform="translate("+dx/ratio+"px,"+dy/ratio+"px)"
   };
   el.onpointercancel=()=>{el.style.transform=original;el.onpointermove=null;el.onpointerup=null};
   el.onpointerup=()=>{
     el.style.transform=original;el.onpointermove=null;el.onpointerup=null;
     if(Math.abs(dx)+Math.abs(dy)<Math.max(1,ratio*5))return;
     const active=ids.includes(b.id)?ids:[b.id];select(active);
     patch({blocks:d.blocks.map((a:Block)=>{
       if(!active.includes(a.id)||a.locked)return a;
       if(handle)return {...a,w:limit(round(a.w+100*dx/inside),2,100),h:limit(round(a.h+dy),1,paperH)};
       const x=limit(round(a.x+dx),0,inside*(1-a.w/100));
       if(tables.includes(a.type))return {...a,x,gap:limit(round(a.gap+dy),0,100)};
       const box=paper?.boxes.find(q=>q.b.id===a.id);
       if(!box)return a;
       if(a.placement==="flow"&&Math.abs(dy)<1)return {...a,x};
       return {...a,x,placement:"fixed",repeat:"محددة",page:pageNo+1,y:limit(round(box.y-d.top+dy),-d.top,paper.height-d.top-box.h)}
     })})
   }
 }
 const area=useRef<HTMLDivElement>(null),pinch=useRef(0);
 useEffect(()=>{area.current?.scrollTo?.(0,0)},[pageNo,docKey]);
 function touch(e:React.TouchEvent){if(e.touches.length!==2){pinch.current=0;return}
  const [a,b]=Array.from(e.touches) as Touch[],dist=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  if(pinch.current)scale(limit(zoom*dist/pinch.current,25,300));pinch.current=dist
 }
 const home=()=>{
   const common=["A4","A5","حراري 80","حراري 58"];
   return <>
    <div className="ps-options ps-shortcuts">
     <button onClick={()=>nav("إعداد الصفحة")}><FileText/>{d.paper}</button>
     <button onClick={()=>nav("رأس المستند")}><ImagePlus/>شعار المحل</button>
     <button onClick={()=>focusType("table","الجداول","الأعمدة")}><Table2/>جدول البنود</button>
     <button onClick={()=>focusType("totals","الإجماليات","نمط العرض")}><Receipt/>الإجماليات</button>
     <button onClick={()=>nav("بيانات المستند")}><User/>بيانات العميل</button>
     <button onClick={()=>nav("العرض والمعاينة","بيانات المعاينة")}><Eye/>اختيار فاتورة</button>
    </div>
    {draft&&!dirty&&<div className="ps-restore">{button("استعادة مسودة سابقة",()=>nav("ملف","الإصدارات"))}</div>}
    <h4>مقاسات شائعة</h4>
    <div className="ps-options">{common.map(x=>button(x,()=>change(resize(d,x)),d.paper===x))}</div>
    <h4>إدارة القالب</h4>
    <div className="ps-options">{["جديد","فتح","الحفظ","الإصدارات"].map(k=>button(k,()=>nav("ملف",k)))}</div>
   </>
 };
 function focusType(type:ElementKind,name:Tab,part:string){
   const a=d.blocks.find(b=>b.type===type&&!b.hidden)??d.blocks.find(b=>b.type===type);
   if(!a){add(type);return}
   select([a.id]);multiple(false);pickCol(0);
   locate(a);
   if(a.hidden||a.locked)nav("الترتيب والطبقات","قفل وإخفاء");
   else nav(name,part)
 }
 function locate(a:Block){
   const at=result.pages.findIndex(v=>v.boxes.some(q=>q.b.id===a.id));
   if(at<0)return;
   flip(at);
   requestAnimationFrame(()=>area.current?.querySelector?.(".ps-picked")?.scrollIntoView({block:"center",inline:"nearest"}))
 }
 function dockTo(k:Panel){
   if(k!=="layers")multiple(false);
   if(k===panel&&open){expand(false);return}
   setPanel(k);expand(true);setQuery("");view(false)
 }
 function panelBody(){
   if(panel==="all")return <Toolbox go={nav} query={query} search={setQuery}/>;
   if(panel==="main")return home();
   if(panel==="add")return <>
    <div className="ps-options ps-shortcuts">
      <button onClick={()=>add("text","اكتب هنا")}><Type/>نص</button>
      <button onClick={()=>nav("إدراج","الصور")}><ImagePlus/>صور وشعار</button>
      <button onClick={()=>nav("إدراج","الحقول الديناميكية")}><Braces/>حقل تلقائي</button>
      <button onClick={()=>nav("إدراج","الجداول")}><Table2/>جدول</button>
      <button onClick={()=>nav("إدراج","الرموز")}><QrCode/>رمز وباركود</button>
      <button onClick={()=>nav("التذييل والتواقيع","التواقيع")}><PenLine/>توقيع وختم</button>
    </div>
    <h4>محتوى إضافي</h4><div className="ps-options">
    {["الأشكال","الخطوط","التاريخ والوقت","عناصر أخرى"].map(x=>button(x,()=>nav("إدراج",x)))}
    {button("الشروط والأحكام",()=>nav("التذييل والتواقيع","الشروط والأحكام"))}
    {button("التسديدات والأقساط",()=>nav("التسديدات والأقساط"))}</div></>;
   if(panel==="look")return <>
    <h4>لون القالب</h4>
    <div className="ps-swatches">{Object.entries(palettes).map(([name,v])=><button key={name} aria-pressed={d.accent===v} onClick={()=>applyColor(v,name==="اقتصادي")}><i style={{background:v}}/>{name}</button>)}</div>
    <div className="ps-options">
     {button("الإطار",()=>nav("الإطارات والخلفيات"))}{button("الخلفية",()=>nav("الإطارات والخلفيات","الخلفية"))}
     {button("الخط العام",()=>nav("التصميم والسمات","الخطوط"))}{button("علامة مائية",()=>nav("الإطارات والخلفيات","العلامة المائية"))}
     {button("الهوامش",()=>nav("إعداد الصفحة","الهوامش"))}{button("السمات",()=>nav("التصميم والسمات"))}
    </div></>;
   if(panel==="layers")return <div className="ps-stack">
    {!d.blocks.length&&button("إضافة أول عنصر",()=>dockTo("add"))}
    {d.blocks.map((a,j)=><div key={a.id}>
      <button aria-pressed={ids.includes(a.id)} onClick={()=>{choose(a);locate(a)}}><small>{j+1}</small>{kinds[a.type]} <span>{a.text.replace(/[{}]/g," ").slice(0,32)}</span></button>
      <button aria-label={a.hidden?"إظهار":"إخفاء"} onClick={()=>update({hidden:!a.hidden},[a.id])}>{a.hidden?<EyeOff/>:<Eye/>}</button>
      <button aria-label={a.locked?"فتح القفل":"قفل"} onClick={()=>update({locked:!a.locked},[a.id])}>{a.locked?<Lock/>:<Unlock/>}</button>
    </div>)}</div>;
   return <>
    <div className="ps-tools" key={tab+sub+(selected?.id||"")}>{controls()}</div>
    {selected&&tab!=="ملف"&&tab!=="الطباعة والتصدير"&&tab!=="العرض والمعاينة"&&<div className="ps-selected">
      <strong>{kinds[selected.type]} {ids.length>1?"("+ids.length+")":""}</strong>
      {button("الموقع",()=>nav("الترتيب والطبقات","الموقع والأبعاد"))}
      {button("الترتيب",()=>nav("الترتيب والطبقات"))}
      {button("نسخ",()=>{const copies=d.blocks.filter(a=>ids.includes(a.id)).map(clone);patch({blocks:[...d.blocks,...copies]});select(copies.map(x=>x.id))})}
      {button("حذف",()=>{patch({blocks:d.blocks.filter(a=>a.locked||!ids.includes(a.id))});select([]);multiple(false);setPanel("layers")},false,!!selected.locked)}
      <button aria-label="إلغاء التحديد" onClick={()=>{select([]);multiple(false);setPanel("main")}}><X/></button>
    </div>}
   </>
 }
 const dock=[
  ["main","الرئيسية",LayoutGrid],["add","إضافة",Plus],["look","المظهر",Palette],
  ["layers","العناصر",Layers]
 ] as const;

 const saveScreen=()=>{
  if(t.name.trim()){void run(()=>commit());return}
  select([]);multiple(false);nav("ملف","الحفظ");
  requestAnimationFrame(()=>board.current?.querySelector<HTMLInputElement>?.(".ps-tools label input:not([type])")?.focus())
 };
 const screen=<section dir="rtl" ref={board} className={"ps-studio ps-editor "+(full?"ps-full":"")}>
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
   <button aria-label="بحث في الأدوات" aria-pressed={open&&panel==="all"} onClick={()=>dockTo("all")}><Search/></button>
   <Rail label="التبويبات الرئيسية" variant="ps-primary" active={panel==="detail"?tab:panel}>
    {dock.map(([key,name,Icon])=><button key={key} aria-pressed={panel===key} onClick={()=>dockTo(key)}><Icon/>{name}</button>)}
    {tabNames.map(name=>{
     const Icon=icons[name];
     return <button key={name} aria-pressed={panel==="detail"&&tab===name} onClick={()=>nav(name,tab===name?sub:tabs[name][0])}><Icon/>{name}</button>
    })}
   </Rail>
   <button aria-label={open?"طي الأدوات":"فتح الأدوات"} aria-expanded={open} onClick={()=>expand(!open)}>{open?<ChevronUp/>:<ChevronDown/>}</button>
  </div>
  {open&&panel==="detail"&&<Rail label="التبويبات الفرعية" variant="ps-secondary" active={tab+sub}>
    {tabs[tab].map(x=><button key={x} aria-pressed={x===sub} onClick={()=>nav(tab,x)}>{x}</button>)}
  </Rail>}
  {open&&<Rail variant="ps-body" label="الأدوات" key={panel==="detail"?tab+sub+(selected?.id||""):panel}>
    {panel==="layers"&&toggle("تحديد متعدد",multi,multiple)}
    {panel==="layers"&&multi&&ids.length>0&&button("تحرير ("+ids.length+")",()=>{multiple(false);nav("الترتيب والطبقات","تجميع")})}
    {panelBody()}
  </Rail>}
 </section>}
 <main className="ps-canvas">
 <div className="ps-info">
 <button onClick={()=>nav("العرض والمعاينة","بيانات المعاينة")}>{doc.id==="demo"?"بيانات تجريبية":doc.label}<ChevronDown/></button>
 <span dir="ltr">{width} × {paper?.height.toFixed(1)} mm</span>
 <button aria-label="تبديل ملء الشاشة" onClick={()=>maximize(!full)}>{full?<Minimize2/>:<Maximize2/>}</button>
 </div>
 <div className="ps-viewport" ref={area} onTouchMove={touch} onTouchEnd={()=>pinch.current=0}>
 {paper&&<div className={"ps-paper "+(ruler&&!preview?"ps-ruler":"")} style={{width:zoom+"%",maxWidth:Math.max(290,width*3.9)*zoom/100,aspectRatio:width+"/"+paper.height}}>
 <Sheet d={d} page={paper} settings={settings} index={pageNo} count={result.pages.length}/>
 {!preview&&<>
 {d.blocks.length===0&&<button className="ps-empty" onClick={()=>{setPanel("add");expand(true)}}><Plus/> إضافة أول عنصر</button>}
 {safe&&<div className="ps-guide" style={{top:d.top/paper.height*100+"%",bottom:d.bottom/paper.height*100+"%",left:d.left/width*100+"%",right:d.right/width*100+"%"}}/>}
 {snap&&<div className="ps-grid" style={{backgroundSize:200/width+"% "+200/paper.height+"%"}}/>}
 {paper.boxes.map(({b,x,y,w,h,index},i)=>{
   const a=d.blocks.find((a:Block)=>a.id===b.id);if(!a)return null;
   const on=ids.includes(b.id);
   return <React.Fragment key={i}><button type="button" aria-label={kinds[b.type]+" "+b.text} className={"ps-hit "+(on?"ps-picked":"")+(a.locked||multi?" ps-fixed":"")} style={{top:y/paper.height*100+"%",left:x/width*100+"%",width:w/width*100+"%",height:h/paper.height*100+"%",transform:b.angle?"rotate("+b.angle+"deg)":""}}
   onPointerDown={e=>drag(e,a)} onClick={()=>choose(a,index)}/>
   {on&&!a.locked&&!tables.includes(a.type)&&<button className="ps-handle" aria-label="تغيير الحجم" style={{left:(x+w)/width*100+"%",top:(y+h)/paper.height*100+"%"}} onPointerDown={e=>drag(e,a,true)}/>}</React.Fragment>
 })}
 </>}
 </div>}
 </div>
 <footer className="ps-strip">{!preview&&<button aria-label="طي أو فتح الأدوات" onClick={()=>expand(!open)}>{open?<ChevronDown/>:<ChevronUp/>}</button>}{button("السابق",()=>flip(pageNo-1),false,!pageNo)}<span>{pageNo+1} / {result.pages.length}</span>
 {button("التالي",()=>flip(pageNo+1),false,pageNo+1>=result.pages.length)}
 {button("−",()=>scale(limit(zoom-15,25,300)))}{button(Math.round(zoom)+"%",()=>scale(100))}{button("+",()=>scale(limit(zoom+15,25,300)))}
 {preview&&button("العودة للتحرير",()=>view(false))}</footer>
 </main>

 </div>
 {confirm&&<div className="ps-shade"><div role="dialog" aria-modal="true"><p>{confirm.msg}</p>{button("متابعة",()=>{ask(null);confirm.fn()})}{button("إلغاء",()=>ask(null))}</div></div>}
 </section>;
 return full?createPortal(screen,document.body):screen
}
