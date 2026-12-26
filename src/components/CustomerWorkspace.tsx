import {customerEmbeddedReturnInvoices} from "../lib/embeddedReturnInvoice";
import {customerReturnCredit} from "../lib/salesReturns";
import React,{useState,useEffect,useMemo} from "react";
import {ref,uploadBytes,getBlob} from "firebase/storage";
import {auth,storage} from "../lib/firebase";
import {printElement} from "../utils/printUtils";
import type {Customer,CustomerFolder,Invoice,Payment,SystemSettings} from "../types";
import {clientAllowed,clientDues,clientPages,clientSales,day,optionalPages,phoneKey,type ClientEvent,type ClientOptions} from "../lib/clientAccounts";
import {customerSources} from "../lib/sheetReferences";
import {agingBucket,AGING_BUCKETS} from "../lib/agingReports";

type Props={
 key?:string;page:string;customers:Customer[];folders:CustomerFolder[];invoices:Invoice[];payments:Payment[];
 settings:SystemSettings;saveSettings:(s:SystemSettings)=>Promise<void>;save:(c:Customer)=>Promise<void>;
 add:(c:Omit<Customer,"id"|"createdAt">)=>Customer;selected:string;select:(id:string)=>void;
 go:(id:string)=>void;collect:(id:string,target:string)=>void;ledger:(id:string)=>void;
};
const fmt=(v:number)=>v.toLocaleString("en-US",{maximumFractionDigits:2});
const shift=(n:number)=>{const d=new Date();d.setDate(d.getDate()+n);return day(d)};
const stamp=()=>day()+"T"+new Date().toTimeString().slice(0,5);
const card="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 shadow-sm";
const primary="bg-blue-700 text-white rounded-xl px-4 py-2.5 font-bold disabled:opacity-50";
const btn="inline-flex items-center justify-center bg-white text-blue-800 border rounded-xl px-3 py-2 font-bold";
const grid="grid gap-3 sm:grid-cols-2 lg:grid-cols-3";
const sum=<T,>(items:T[],fn:(t:T)=>number)=>items.reduce((n,t)=>n+fn(t),0);
function download(blob:Blob,name:string){
 const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
export function ClientAlerts({customers,settings,open}:Pick<Props,"customers"|"settings">&{open:(id:string)=>void}){
 const [now,set]=useState(stamp);
 useEffect(()=>{const h=setInterval(()=>set(stamp()),30000);return ()=>clearInterval(h)},[]);
 if(!clientAllowed("client-calendar",settings)||settings.customerOptions?.alerts===false)return null;
 const due=customers.flatMap(c=>(c.clientEvents||[]).filter(e=>e.status==="مفتوح"&&e.alert&&e.alert<=now).map(e=>({c,e})));
 return due.length?<button className="w-full rounded-xl mb-3 bg-amber-100 text-amber-950 p-3 font-bold" onClick={()=>open(due[0].c.id)}>
 تذكيرات مستحقة ({due.length}) · {due[0].c.name} · {due[0].e.type} · عرض المواعيد</button>:null;
}
export function CustomerWorkspace({page,customers,folders,invoices,payments,settings,saveSettings,save,add,selected,select,go,collect,ledger}:Props){
 const options=settings.customerOptions||{},today=day();
 const [msg,message]=useState(""),[busy,lock]=useState(false),[query,search]=useState(""),[group,filter]=useState("");
 const [period,when]=useState("الكل"),[status,state]=useState("الكل"),[order,sort]=useState(1);
 const [from,start]=useState(""),[to,end]=useState(""),[only,focus]=useState(false);
 const [detail,setDetail]=useState("");
 const compute=()=>customers.filter(c=>!c.posWalkIn).map(c=>{
   const docs=invoices.filter(i=>i.customerId===c.id);
   const sales=clientSales(c,docs),dues=clientDues(c,docs),paid=payments.filter(p=>p.customerId===c.id);
   const remaining=sum(dues,d=>d.amount);
   const late=dues.filter(d=>d.amount&&d.dueDate&&d.dueDate<today);
   const days=Math.max(0,...late.map(d=>(Date.parse(today)-Date.parse(d.dueDate!))/86400000));
   const total=sum(sales,r=>r.amount);
   const points=Math.floor(total/(options.rate||1000))-sum(c.rewards||[],r=>r.points);
   return {c,docs,sales,dues,paid,remaining,late,days,total,points,returnCredit:customerReturnCredit([...docs,...customerEmbeddedReturnInvoices([c])],c.id)};
 });
 const all:ReturnType<typeof compute>=useMemo(compute,[customers,invoices,payments,today,options.rate]);
 const list=all.filter(({c})=>(!group||c.clientGroups?.includes(group))&&
  [c.name,c.phone,c.address,c.clientCode].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
 const current=list.find(r=>r.c.id===selected)||list[0],c=current?.c;
 const groups=Array.from(new Set<string>([...(options.groups||[]),...customers.flatMap(c=>c.clientGroups||[])]));
 const enabled=(k:string)=>clientAllowed(k,settings);
 function jump(k:string,id?:string){if(id)select(id);go(k)}
 async function run(fn:()=>Promise<void>){
   if(busy)return;
   lock(true);message("");
   try{await fn();message("تم الحفظ")}catch(e){message(e instanceof Error?e.message:"تعذّر الحفظ، راجع الاتصال")}finally{lock(false)}
 }
 function submit(fn:(data:FormData)=>Promise<void>){
   return (e:React.FormEvent<HTMLFormElement>)=>{e.preventDefault();const form=e.currentTarget,data=new FormData(form);
     void run(async()=>{await fn(data);form.reset()})}
 }
 const text=(d:FormData,k:string)=>String(d.get(k)||"").trim();
 const prefs=(patch:ClientOptions)=>saveSettings({...settings,customerOptions:{...options,...patch}});
 const flags={requirePhone:"الهاتف إلزامي",requireAddress:"العنوان إلزامي",uniquePhone:"منع تكرار الهاتف",numbering:"ترقيم تلقائي",block:"منع تجاوز الحد بدلاً من التنبيه",alerts:"تنبيه داخل النظام",guarantor:"بيانات الكفيل",documents:"إرفاق ملفات خاصة بالحساب السحابي"};
 const field=(name:string,label:string,type="text",value:string|number="",required=false)=>
   <label key={name}>{label}<input name={name} type={type} required={required} defaultValue={value} min={type==="number"?0:undefined}/></label>;
 const saveButton=<button disabled={busy} className={primary}>{busy?"جارٍ الحفظ…":"حفظ"}</button>;
 const checks=(client?:Customer)=><div className="flex gap-3 flex-wrap">{groups.map(g=><label key={g}><input type="checkbox" name="groups" value={g} defaultChecked={client?.clientGroups?.includes(g)}/> {g}</label>)}</div>;
 const links=(keys:string[],id?:string)=><div className="flex gap-2 flex-wrap">{keys.filter(k=>k!==page&&enabled(k)).map(k=><button className={btn} key={k} onClick={()=>jump(k,id)}>{clientPages[k]}</button>)}</div>;
 const filterBar=<div className={grid}><input placeholder="ابحث بالاسم أو الهاتف أو العنوان أو الرقم" value={query} onChange={e=>search(e.target.value)}/>
 <select value={group} onChange={e=>filter(e.target.value)}><option value="">كل المجموعات</option>{groups.map(g=><option key={g}>{g}</option>)}</select></div>;
 const picker=<section className={card}>{filterBar}
 {c?<><select aria-label="تحديد العميل" value={c.id} onChange={e=>{select(e.target.value);setDetail("")}}>{list.map(({c})=><option key={c.id} value={c.id}>{c.name} · {c.phone} {c.clientCode?"#"+c.clientCode:""}</option>)}</select>
 <div className="flex flex-wrap items-center gap-2"><strong>{c.name} · المتبقي {fmt(current.remaining)} {settings.currency}</strong>
 {enabled("ledger")&&<button className={btn} onClick={()=>ledger(c.id)}>فتح الحساب</button>}</div>{current.returnCredit>0&&<p className="rounded-xl bg-emerald-50 p-3 text-emerald-900 font-bold">رصيد دائن متاح للعميل: {fmt(current.returnCredit)} {settings.currency}</p>}
 {links(["client-groups","client-calendar","client-contact","client-crm","client-rewards"],c.id)}</>:<p>لا يوجد عميل مطابق</p>}</section>;
 const range=(d:string)=>period==="الكل"||!!d&&(period==="اليوم"?d===today:period==="غداً"?d===shift(1):period==="هذا الشهر"?d.slice(0,7)===today.slice(0,7):d>=today&&d<=shift(6));
 const dates=<select value={period} onChange={e=>when(e.target.value)}>{["الكل","اليوم","غداً","٧ أيام من اليوم","هذا الشهر"].map(k=><option key={k}>{k}</option>)}</select>;
 const title=clientPages[page];
 function body(){
 if(page==="client-settings")return <form className={card} onSubmit={submit(async d=>{
   await prefs({...Object.fromEntries(Object.keys(flags).map(k=>[k,d.has(k)])),hidden:optionalPages.filter(k=>!d.has(k)),
   rate:Number(d.get("rate"))||1000,limit:Number(d.get("limit")),goodDays:Number(d.get("goodDays"))})
 })}>
 <h3>الفروع المفعّلة</h3><div className={grid}>{optionalPages.map(k=><label key={k}><input type="checkbox" name={k} defaultChecked={!options.hidden?.includes(k)}/> {clientPages[k]}</label>)}</div>
 <h3>بيانات العميل وسياسة البيع</h3><div className={grid}>{Object.entries(flags).map(([k,v])=><label key={k}><input type="checkbox" name={k} defaultChecked={options[k as keyof ClientOptions]===true||(["alerts","guarantor","documents","numbering"].includes(k)&&options[k as keyof ClientOptions]!==false)}/> {v}</label>)}</div>
 <div className={grid}>{field("limit","حد الدين الافتراضي (0 بدون حد)","number",options.limit||0)}
 {field("goodDays","مهلة التأخير قبل تصنيف العميل متأخراً بالأيام","number",options.goodDays??7)}
 <label>قيمة المشتريات لكل نقطة على كامل السجل<input required name="rate" type="number" min="1" defaultValue={options.rate||1000}/></label></div>{saveButton}</form>;
 if(page==="client-add"||page==="client-groups"){
   const editing=page==="client-groups",old=editing?c:undefined;
   return <>
   {editing&&picker}
   <form className={card+" flex flex-wrap gap-2 items-center"} onSubmit={submit(async d=>{
     const g=text(d,"group");if(!g||groups.includes(g))throw Error("أدخل اسماً جديداً للمجموعة");
     await prefs({groups:[...groups,g]});
   })}><div className="flex-1"><input name="group" placeholder="اسم مجموعة جديدة" required/></div><button disabled={busy} className={btn}>إضافة مجموعة</button></form>
   {(!editing||old)&&<form key={old?.id||"new"} className={card} onSubmit={submit(async d=>{
     const name=text(d,"name"),phone=text(d,"phone"),openingBalance=Number(d.get("opening"));
     if(!name||((options.requirePhone||phone)&&!phoneKey(phone))||(options.requireAddress&&!text(d,"address")))throw Error("راجع بيانات العميل المطلوبة");
     if(phone&&options.uniquePhone&&customers.some(x=>x.id!==old?.id&&phoneKey(x.phone)===phoneKey(phone)))throw Error("الهاتف مسجل لعميل آخر");
     const limit=text(d,"limit")===""?options.limit:Number(d.get("limit"));
     if(limit&&openingBalance>limit&&(options.block||!confirm("يتجاوز الرصيد الحد الائتماني، هل تستمر؟")))throw Error("راجع الحد الائتماني");
     const clientFiles=[...(old?.clientFiles||[])];
     for(const file of d.getAll("files")){
       if(typeof file==="string"||!file.size)continue;
       const uid=auth.currentUser?.uid;if(!uid)throw Error("سجّل الدخول لإرفاق الملفات");
       const path="users/"+uid+"/customer-files/"+crypto.randomUUID();
       await uploadBytes(ref(storage,path),file);clientFiles.push({name:file.name,path});
     }
     const data={name,phone,address:text(d,"address"),folderId:text(d,"folder"),clientFiles,
       clientGroups:d.getAll("groups").map(String),salaryType:text(d,"salary"),hasSalary:!!text(d,"salary"),
       profile:{...old?.profile,occupation:text(d,"occupation"),notes:text(d,"notes"),
         ...(options.guarantor===false?{}:{guarantorName:text(d,"guarantor"),guarantorPhone:text(d,"guarantorPhone")})},
       creditLimit:text(d,"limit")===""?null:Number(d.get("limit"))};
     if(old)await save({...old,...data});
     else {const result=add({...data,openingBalance,...(options.numbering===false?{}:{clientCode:1+Math.max(0,...customers.map(x=>x.clientCode||0))})});
       jump("client-groups",result.id)}
   })}><h3>{editing?"تعديل ملف العميل ومجموعاته":"بيانات العميل"}</h3>
   <div className={grid}>{field("name","اسم العميل","text",old?.name,true)}{field("phone","الهاتف","tel",old?.phone,options.requirePhone)}
   {field("address","العنوان","text",old?.address,options.requireAddress)}{field("occupation","المهنة","text",old?.profile?.occupation)}
   {field("salary","نوع الراتب إن وجد","text",old?.salaryType)}
   <label>المجلد<select name="folder" defaultValue={old?.folderId||""}><option value="">الرئيسي</option>{folders.filter(f=>!f.isDeleted).map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
   {field("limit","حد الدين (فارغ لاتباع الإعدادات)","number",old?.creditLimit??"")}
   {!editing&&field("opening","رصيد افتتاحي على العميل","number")}
   {options.guarantor!==false&&<>{field("guarantor","الكفيل","text",old?.profile?.guarantorName)}{field("guarantorPhone","هاتف الكفيل","tel",old?.profile?.guarantorPhone)}</>}
   {field("notes","ملاحظات","text",old?.profile?.notes)}
   {options.documents!==false&&<label>المرفقات الخاصة<input type="file" name="files" multiple/></label>}</div>
   {options.documents!==false&&old?.clientFiles?.map(f=><button key={f.path} type="button" className={btn} onClick={()=>getBlob(ref(storage,f.path)).then(blob=>download(blob,f.name)).catch(()=>message("تعذّر فتح الملف"))}>{f.name}</button>)}
   <h3>المجموعات</h3>{checks(old)}{saveButton}</form>}</>
 }
 if(page==="overdue"||page==="client-plans"){
   const plans=page==="client-plans";
   const rows=list.flatMap(r=>r.dues).filter(d=>plans?!!d.installment||d.document.includes("فروقات"):d.amount>0)
    .filter(d=>range(d.dueDate||"")).map(d=>({...d,late:d.amount>0&&!!d.dueDate&&d.dueDate<today,
       state:!d.amount?"مسدّد":d.amount<d.total?"جزئي":"غير مسدّد"}))
    .filter(d=>status==="الكل"||status===d.state||(status==="متأخر"&&d.late)||(status==="بلا موعد"&&!d.dueDate))
    .sort((a,b)=>(a.dueDate||"z").localeCompare(b.dueDate||"z"));
   return <>{filterBar}<div className={grid}>{dates}<select value={status} onChange={e=>state(e.target.value)}>{["الكل","متأخر","بلا موعد",...(plans?["مسدّد","جزئي","غير مسدّد"]:[])].map(k=><option key={k}>{k}</option>)}</select></div>
   <h3>{rows.length} مستند وقسط · المتبقي {fmt(sum(rows,r=>r.amount))} {settings.currency}</h3>
   {rows.map(d=><article key={d.id} className={card}><div className="flex justify-between gap-2"><b>{d.name} · {d.document}</b><strong className={d.late?"text-rose-700":"text-emerald-700"}>{d.returnCreditApplied&&!d.amount?"مسوّى بمرتجع":d.state}</strong></div>
    <p>{d.dueDate||"بلا موعد"} · {d.late?AGING_BUCKETS[agingBucket(d.dueDate,today)]+" · "+((Date.parse(today)-Date.parse(d.dueDate!))/86400000)+" يوم":""}</p>
    <p>{d.installment&&<>القسط {fmt(d.total)} · المسدّد {fmt(d.paidAmount??d.total-d.amount)} · {d.returnCreditApplied?<>تسوية مرتجع {fmt(d.returnCreditApplied)} · </>:null}</>}المتبقي <b>{fmt(d.amount)} {settings.currency}</b></p>
    <div className="flex flex-wrap gap-2">{d.amount>0&&<button className={primary} onClick={()=>collect(d.partyId,d.id)}>تسديد</button>}
      <button className={btn} onClick={()=>ledger(d.partyId)}>فتح الحساب</button>{links(["client-calendar","client-contact"],d.partyId)}</div></article>)}</>
 }
 if(page==="client-home"||page==="client-reports"){
   const history=page==="client-reports";
   const columns=["العميل","المبيعات","الربح","التحصيل","الرصيد الحالي","أيام التأخير","متوسط المستند","الحد","التقييم","المبيعات السابقة","تاريخ الإضافة","آخر شراء"];
   const previous=from&&to&&to>=from?new Date(2*Date.parse(from)-Date.parse(to)-86400000).toISOString().slice(0,10):"";
   const during=(v:string)=>(!from||v>=from)&&(!to||v<=to);
   const rows=list.map(r=>{
     const sales=r.sales.filter(s=>during(s.date)),total=sum(sales,s=>s.amount),limit=r.c.creditLimit??options.limit??0;
     const last=r.sales.map(s=>s.date).sort().pop()||"";
     const label=r.days>(options.goodDays??7)?"متأخر":r.days?"ضمن المهلة":r.dues.some(d=>d.dueDate&&d.dueDate<=today)?"منتظم":"لا يوجد تأخير مسجل";
     const values=[r.c.name,total,total-sum(sales,s=>s.cost),sum(r.paid.filter(p=>during(p.date.slice(0,10))),p=>p.amount),
      r.remaining,r.days,total/Math.max(1,new Set(sales.map(s=>s.id)).size),limit||"—",label,
      previous?sum(r.sales.filter(s=>s.date>=previous&&s.date<from),s=>s.amount):"—",r.c.createdAt.slice(0,10),last||"—"];
     return {...r,values,last,limit};
   }).filter(r=>status==="الكل"||(status==="متأخر"&&r.days>0)||(status==="تجاوز الحد"&&r.limit>0&&r.remaining>r.limit)||
   (status==="جديد هذا الشهر"&&r.c.createdAt.slice(0,7)===today.slice(0,7))||(status==="بلا شراء منذ 30 يوماً"&&r.last<shift(-30)))
   .sort((a,b)=>String(b.values[order]).localeCompare(String(a.values[order]),"ar",{numeric:true}));
   const stats=[
     ["إجمالي العملاء",list.length,"customers"],["عملاء اشتروا خلال 30 يوماً",list.filter(r=>r.sales.some(s=>s.date>=shift(-29))).length,"client-reports"],
     ["جدد هذا الشهر",list.filter(r=>r.c.createdAt.slice(0,7)===today.slice(0,7)).length,"client-reports"],
     ["إجمالي الديون",sum(list,r=>r.remaining),"ledger"],["مستحق اليوم",sum(list,r=>sum(r.dues.filter(d=>d.dueDate===today),d=>d.amount)),"overdue"],
     ["تحصيل اليوم",sum(list,r=>sum(r.paid.filter(p=>p.date.slice(0,10)===today),p=>p.amount)),"client-collections"],
     ["متأخرات",sum(list,r=>sum(r.late,d=>d.amount)),"overdue"]
   ] as const;
   const peak=Math.max(1,...rows.map(r=>r.total));
   return <>{filterBar}{!history?<><div className={grid}>{stats.map(([label,n,k])=><button key={label} className={card+" text-right"} disabled={!enabled(k)} onClick={()=>go(k)}>{label}<b className="block text-2xl text-blue-800">{fmt(n)}</b></button>)}</div>
   {links(["client-add","client-reports","client-settings"])}<section className={card}><h3>أعلى العملاء شراءً · {settings.currency}</h3>
   {rows.filter(r=>r.total>0).slice(0,8).map(r=><button key={r.c.id} className="block w-full text-right" onClick={()=>jump("client-groups",r.c.id)}>{r.c.name} · {fmt(r.total)}<span className="mt-1 block h-2 rounded-full bg-blue-600" style={{width:r.total/peak*100+"%"}}/></button>)}</section></>:
   <><div className={grid}><label>من<input type="date" value={from} onChange={e=>start(e.target.value)}/></label><label>إلى<input type="date" min={from} value={to} onChange={e=>end(e.target.value)}/></label>
   <label>عرض<select value={status} onChange={e=>state(e.target.value)}>{["الكل","متأخر","تجاوز الحد","جديد هذا الشهر","بلا شراء منذ 30 يوماً"].map(k=><option key={k}>{k}</option>)}</select></label></div>
   <div className="flex gap-2"><button className={btn} onClick={()=>printElement("client-report",{title})}>طباعة</button>
   <button className={btn} onClick={()=>{
     const csv=[columns,...rows.map(r=>r.values)].map(row=>row.map(v=>'"'+String(v).replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(",")).join("\n");
     download(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}),"العملاء.csv")
   }}>تصدير الجدول</button></div>
   <div id="client-report" className={card+" overflow-auto"}><h3>{title} · {settings.currency} · {from||"البداية"} — {to||"الآن"}</h3>
   <p>المبيعات {fmt(sum(rows,r=>Number(r.values[1])))} · التحصيل {fmt(sum(rows,r=>Number(r.values[3])))} · الرصيد الحالي {fmt(sum(rows,r=>r.remaining))}</p>
   <p>{previous?"المقارنة مع الفترة من "+previous+" إلى ما قبل "+from:"حدّد بداية ونهاية الفترة لمقارنة المبيعات."} التقييم بحسب التأخير الحالي.</p>
   <table className="whitespace-nowrap text-right w-full"><thead><tr>{columns.map((v,i)=><th className="p-3 bg-slate-100" key={v}><button onClick={()=>sort(i)}>{v}{order===i?" ↓":""}</button></th>)}</tr></thead>
   <tbody>{rows.map(r=><tr key={r.c.id} className="border-b">{r.values.map((v,i)=><td key={i} className="p-3">{i===0?<button className="text-blue-700" onClick={()=>jump("client-groups",r.c.id)}>{v}</button>:typeof v==="number"?fmt(v):v}</td>)}</tr>)}</tbody></table></div></>}</>
 }
 if(page==="client-rewards")return <>{picker}{c&&<section key={c.id} className={card}><h3>الرصيد {fmt(current.points)} نقطة</h3>
 <p>كل {fmt(options.rate||1000)} {settings.currency} من صافي المشتريات = نقطة واحدة. يتغيّر الرصيد مع المرتجعات.</p>
 <form className={grid} onSubmit={submit(async d=>{
   const name=text(d,"name"),points=Number(d.get("points"));
   if(!name||points<=0||points>current.points)throw Error("راجع المكافأة والنقاط المتاحة");
   await save({...c,rewards:[{name,points,date:stamp()},...c.rewards||[]]})
 })}>{field("name","المكافأة المسلّمة","text","",true)}<label>النقاط المستبدلة<input name="points" type="number" required min="1" max={Math.max(0,current.points)}/></label>{saveButton}</form>
 {c.rewards?.map((r,i)=><p key={i}>{r.date.replace("T"," ")} · {r.name} · {r.points} نقطة</p>)}</section>}</>;
 const calendar=page==="client-calendar",contact=page==="client-contact";
 const events=(calendar&&!only?list:current?[current]:[]).flatMap(r=>(r.c.clientEvents||[]).map(e=>({owner:r.c,e})))
   .filter(({e})=>(!calendar||!!e.alert)&&range(e.date.slice(0,10))&&(status==="الكل"||status===e.status))
   .sort((a,b)=>a.e.date.localeCompare(b.e.date)*(calendar?1:-1));
 const number=c&&phoneKey(c.phone||"");
 const sources=c?customerSources(c,current.docs).sources.filter(s=>s.rows.length):[];
 const doc=sources.find(s=>s.id===detail);
 const content=c?"السيد/ة "+c.name+"، "+(doc?doc.name+"\n"+doc.rows.map(r=>r.details+" × "+r.quantity+" — "+fmt(r.total)).join("\n")+"\nالمتبقي "+fmt(doc.balance||0):
 "المتبقي على حسابكم "+fmt(current.remaining))+" "+settings.currency+"\n"+settings.companyName:"";
 return <>{picker}{c&&<section className={card} key={c.id}>
 {contact&&<><select value={detail} onChange={e=>setDetail(e.target.value)}><option value="">تذكير برصيد الحساب</option>{sources.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
 <p className="whitespace-pre-line">{content}</p>
 <div className="flex gap-2 flex-wrap">{number?<><a className={btn} href={"tel:"+c.phone}>اتصال</a><a className={btn} href={"sms:"+c.phone+"?body="+encodeURIComponent(content)}>رسالة</a>
 <a className={btn} target="_blank" rel="noreferrer" href={"https://wa.me/"+number+"?text="+encodeURIComponent(content)}>واتساب</a></>:<p>أضف هاتف العميل للتواصل</p>}
 <button className={btn} onClick={async()=>{try{if(navigator.share)await navigator.share({text:content});else{await navigator.clipboard.writeText(content);message("تم النسخ")}}catch{message("لم تتم المشاركة")}}}>مشاركة</button></div></>}
 <h3>{calendar?"إضافة موعد":contact?"تسجيل نتيجة التواصل":"تسجيل متابعة"} · {c.name}</h3>
 <form className="space-y-3" onSubmit={submit(async d=>{
   const date=text(d,"date"),alert=text(d,"alert")||(calendar?date:"");
   if(alert&&alert>date&&calendar)throw Error("اختر تنبيهاً قبل الموعد أو عند حلوله");
   const event:ClientEvent={id:crypto.randomUUID(),type:text(d,"type"),date,note:text(d,"note"),alert,amount:Number(d.get("amount")),status:alert?"مفتوح":"مكتمل"};
   await save({...c,clientEvents:[event,...c.clientEvents||[]]})
 })}><div className={grid}><label>النوع<select name="type">{["متابعة","وعد بالتسديد","اتصال","زيارة","طلب","شكوى","رسالة","واتساب"].map(k=><option key={k}>{k}</option>)}</select></label>
 {field("date",calendar?"الموعد":"تاريخ التواصل","datetime-local",stamp(),true)}{field("alert",calendar?"تنبيه (افتراضياً عند الموعد)":"تذكير لاحق","datetime-local")}
 {field("amount","المبلغ المتوقع","number")}{field("note","الملاحظات أو النتيجة","text","",!calendar)}</div>{saveButton}</form>
 {!calendar&&!contact&&<details><summary>حركة الحساب والمبيعات</summary>{sources.map(s=><p key={s.id}>{s.name} · المتبقي {fmt(s.balance||0)}</p>)}{current.paid.map(p=><p key={p.id}>{p.date.slice(0,10)} · تسديد {fmt(p.amount)}</p>)}</details>}
 </section>}
 <div className={grid}>{dates}<select value={status} onChange={e=>state(e.target.value)}>{["الكل","مفتوح","مكتمل","ملغى"].map(k=><option key={k}>{k}</option>)}</select>
 {calendar&&<label><input type="checkbox" checked={only} onChange={e=>focus(e.target.checked)}/> العميل المحدد فقط</label>}</div>
 {!events.length&&<p>لا توجد متابعات مطابقة</p>}
 {events.map(({owner,e})=><article className={card} key={e.id}><h3>{owner.name} · {e.type} · {e.status}</h3><p>{e.date.replace("T"," ")} · {e.note} {e.amount?fmt(e.amount)+" "+settings.currency:""}</p>
 {e.alert&&<p>التنبيه {e.alert.replace("T"," ")}</p>}
 <div className="flex gap-2 flex-wrap">{(e.status==="مفتوح"?["مكتمل","ملغى"]:["مفتوح"]).map(v=><button key={v} disabled={busy} className={btn} onClick={()=>run(()=>save({...owner,clientEvents:owner.clientEvents?.map(x=>x.id===e.id?{...x,status:v}:x)}))}>{v==="مفتوح"?"إعادة فتح":v}</button>)}
 {links(["client-contact","client-crm"],owner.id)}</div></article>)}</>;
 }
 return <section dir="rtl" className="space-y-4 text-slate-800 [&_h3]:font-bold [&_input:not([type=checkbox])]:w-full [&_input]:rounded-xl [&_input]:border [&_input]:p-2.5 [&_select]:w-full [&_select]:rounded-xl [&_select]:border [&_select]:p-2.5 [&_select]:bg-white [&_label]:text-sm">
 <h2 className="text-xl font-bold">{title}</h2>{msg&&<button role="status" className="sticky top-1 z-10 bg-slate-900 text-white p-3 rounded-xl" onClick={()=>message("")}>{msg} ×</button>}{body()}</section>
}
