import {placement,preparePlacement,receiptPart} from "./documentPlacement";
import {receiptField,type ReceiptDesign,type ReceiptText,type ReceiptSelection} from "./receiptDesign";
import {settlementTimeline,selectedSettlementFields,closingFieldLabel,closingFields,type PaymentDisplay} from "./settlementPresentation";
import {areaOf,matches,zones,numberSpace} from "./zones";
import type {DocumentTableGroup} from "../lib/templatePrintData";
import type { SystemSettings } from "../types";
import {sample,dimensions,values,column,type Block,type Design,type Doc,type Cell,type DataTable} from "./model";

export type Box={receipt?:ReceiptSelection & {instance:string};b:Block;x:number;y:number;w:number;h:number;lines:string[];endPos?:number;endRow?:number;pos?:number;last?:number;lastCol?:number;head?:boolean;index?:number;row?:number};
export type Paper={width:number;height:number;boxes:Box[];headEnd?:number;footStart?:number};
export const tables=["table","plan","payments","custom","totals"];
export function source(b:Block,doc:Doc):DataTable{
 if(b.type==="table"){
  if(!b.only)return doc;
  const include=b.only.split("|"),extra=doc.extra;
  const picks=(extra?.headers||[]).map((name,i)=>({name,i})).filter(q=>include.includes(q.name));
  const serial=include.includes("التسلسل");
  return {headers:[...doc.headers,...(serial?["التسلسل"]:[]),...picks.map(q=>q.name)],rows:doc.rows.map((r,j)=>[...r,...(serial?[j+1]:[]),...picks.map(q=>extra?.rows[j]?.[q.i]??"")])}
 }
 if(b.type==="custom"){
   const [headers,...rows]=b.text.split("\n").map(x=>x.split("|"));return {headers,rows};
 }
 if(b.type==="totals"){
   const selected=(b.only||"").split("|");
   const rows=(doc.totals||[]).filter(([k])=>!b.only||selected.includes(k));
   // If explicitly selecting the current invoice value alone, respect that
   // choice even when it equals the historical end value (normally omitted
   // from the default summary to avoid repeating identical figures).
   const current="قيمة الفاتورة الحالية",after="قيمة الفاتورة بعد الحركات";
   if(doc.fields?.["مرجع الإجماليات"]&&selected.includes(current)&&!rows.some(([k])=>k===current||k===after)&&typeof doc.fields[current]==="number"){
     const paid=rows.findIndex(([k])=>k==="المسدّد");rows.splice(paid<0?rows.length:paid,0,[current,doc.fields[current]]);
   }
   if(b.summaryOrder&&doc.fields?.["مرجع الإجماليات"]){
     const order=new Map(b.summaryOrder.split("|").map((key,index)=>[key,index]));
     rows.sort(([a],[c])=>(order.get(a)??Infinity)-(order.get(c)??Infinity));
   }
   return b.layout==="أفقي"?{headers:rows.map(r=>r[0]),rows:rows.length?[rows.map(r=>r[1])]:[]}:{headers:["البيان","القيمة"],rows}
 }
 return (b.type==="payments"?doc.payments:doc.plan)||{headers:[],rows:[]}
}
export function format(v:Cell,d:Design){
 return typeof v==="string"?v:v===0&&d.hideZero?"":v.toLocaleString(d.digits?"ar-EG":"en-US",{maximumFractionDigits:d.decimals,useGrouping:d.separator});
}
export function wrap(text:string,w:number,measure:(s:string)=>number){
 const out:string[]=[];
 for(const line of text.split("\n")){
   let row="";
   for(const word of line.split(/(\s+)/)){
     if(row&&measure(row+word)>w){out.push(row.trimEnd());row=""}
     if(measure(word)>w)for(const ch of word){
       if(row&&measure(row+ch)>w){out.push(row);row=""}
       row+=ch
     }else row+=row?word:word.trimStart()
   }
   out.push(row)
 }
 return out;
}
export const pads=(b:Block)=>[b.padLeft,b.padRight,b.padTop,b.padBottom].map(v=>v>=0?v:b.pad);
export const fontSize=(b:Block)=>b.size*25.4/72;
export const font=(b:Block,d:Design)=>(b.italic?"italic ":"")+(b.bold?"bold ":"")+fontSize(b)+'px "'+(b.font||d.font).replace(/["\\]/g,"")+'","DejaVu Sans",sans-serif';
// Column positions belong to the design. Map the incoming document before applying styles.
export function invoiceColumns(schema:Design["invoiceSchema"],doc:Doc):Doc{
 if(!schema)return doc;
 if(schema==="sheet"&&doc.headers.length===4&&doc.headers[3]==="المبلغ"){
   const unit=doc.extra?.headers.indexOf("الوحدة")??-1;
   return {...doc,headers:["البيان","الكمية","الوحدة","السعر","المبلغ"],
     rows:doc.rows.map(([name,q,price,sum],i)=>[name,q,doc.extra?.rows[i]?.[unit]??"",price,sum])};
 }
 if(schema==="invoice"&&doc.headers.length===5&&doc.headers[2]==="الوحدة"){
   return {...doc,headers:["البيان","الكمية","سعر الوحدة","المبلغ"],
     rows:doc.rows.map(([name,q,,price,sum])=>[name,q,price,sum]),
     extra:{headers:["الوحدة",...(doc.extra?.headers||[]).filter(h=>h!=="الوحدة")],rows:doc.rows.map((r,i)=>[r[2],...(doc.extra?.headers||[]).flatMap((h,j)=>h==="الوحدة"?[]:[doc.extra?.rows[i]?.[j]??""])])}};
 }
 return doc;
}
type Measure=Pick<CanvasRenderingContext2D,"measureText"|"font">;
type Limits=(n:number)=>{start:number;end:number};
type Followers=Map<string,Block[]>;

// Table positions are measured in paper units, not screen pixels.
export function tableEnds(pages:Paper[]){
 const ends=new Map<string,{page:number;top:number;bottom:number}>();
 pages.forEach((p,i)=>{
  for(const q of p.boxes){
   if((q.b.type!=="table"&&!q.receipt)||areaOf(q.b)!==zones[1])continue;
   const last=ends.get(q.b.id);
   if(!last||last.page!==i+1)ends.set(q.b.id,{page:i+1,top:q.y,bottom:q.y+q.h});
   else {last.bottom=Math.max(last.bottom,q.y+q.h);last.top=Math.min(last.top,q.y)}
  }
 });
 return ends
}
export function attachBelow(b:Block,y:number,page:number,ends:ReturnType<typeof tableEnds>,legacy=false){
 const near=[...ends].filter(([,r])=>r.page===page&&(y>=r.bottom-.01||legacy&&y>r.top+(r.bottom-r.top)*.55))
  .sort((a,c)=>c[1].bottom-a[1].bottom)[0];
 return near?{...b,tableAnchor:near[0],tableOffset:Math.max(1,y-near[1].bottom)}:b
}
function canFollow(b:Block){
 return b.placement==="free"&&areaOf(b)===zones[1]&&b.type!=="table"&&b.type!=="break"&&b.tableAnchor!=="pinned"
}
type LayoutDesign=Design & {__hasReceiptTotals?:boolean;__settlementTable?:string|null};
export function layout(d:LayoutDesign,doc:Doc,s:SystemSettings,ctx:Measure){
 if(d.__settlementTable===undefined){
  if((d.paymentPlacement||d.totalsPlacement)&&doc.settlementTimeline){
   const resolved=preparePlacement(d,doc);d=resolved.design;doc=resolved.doc;
  }
  const mapped=invoiceColumns(d.invoiceSchema,doc),fields=values(doc,s);
  const picked=d.settlementDisplay&&doc.settlementTimeline&&(d.settlementDesign?.fields.length||selectedSettlementFields(d.settlementFields).length)?d.blocks.find(b=>b.type==="table"&&!b.hidden&&areaOf(b)===zones[1]&&source(b,mapped).headers.some((_,j)=>!b.columns[j]?.hidden)&&
   ({"دائماً":true,"عند الخصم":!!fields["الخصم"],"عند وجود دين":Number(fields["المتبقي"])>0,"عند السداد الكامل":fields["المتبقي"]===0,"عند التقسيط":!!doc.plan?.rows.length,"عند وجود تسديد":!!doc.payments?.rows.length}[b.condition]??true)):undefined;
  d={...d,__hasReceiptTotals:!!d.settlementDesign&&d.blocks.some(b=>b.type==="totals"&&b.receiptTotals&&!b.hidden&&b.condition==="دائماً"),__settlementTable:picked?.id??null,blocks:picked&&d.paymentPlacement!=="جدول مستقل"?d.blocks.filter(b=>b.type!=="payments"):d.blocks};
 }
 const anchors=new Set(d.blocks.filter(b=>b.type==="table"&&!b.hidden&&areaOf(b)===zones[1]).map(b=>b.id));
 const pinned=d.blocks.filter(b=>b.tableAnchor==="pinned"&&b.placement==="free"&&tables.includes(b.type)&&areaOf(b)===zones[1]);
 if(pinned.length){
  const result=layout({...d,blocks:d.blocks.filter(b=>!pinned.includes(b))},doc,s,ctx);
  for(const b of pinned){
   const page=result.pages[b.page-1];if(!page)continue;
   const measured=flow({...d,head:0,footer:0,pageNumbers:false,blocks:[{...b,placement:"flow"}]},doc,s,ctx);
   for(const q of measured.pages[0].boxes)page.boxes.push({...q,y:q.y+b.y,b:{...q.b,placement:"free",y:b.y}});
  }
  return result
 }
 const candidates=d.blocks.filter(b=>canFollow(b)&&!b.hidden&&!(b.type==="totals"&&d.sections&&(d.summaryBottom||d.summaryMode==="الكل")));
 if(!anchors.size||!candidates.length)return renderLayout(d,doc,s,ctx);
 // Old templates only contain absolute coordinates from the studio's three-row example.
 let ends:ReturnType<typeof tableEnds>=new Map();
 if(candidates.some(b=>!b.tableAnchor)){
   const reference={...d,blocks:d.blocks.filter(b=>!canFollow(b))};
   try{ends=tableEnds(renderLayout(reference,sample(3),s,ctx).pages)}
   catch{ends=tableEnds(renderLayout(reference,doc,s,ctx).pages)}
 }
 const followers:Followers=new Map(),moved=new Set<string>();
 for(const b of candidates){
  const item=b.tableAnchor?b:attachBelow(b,d.top+b.y,b.repeat==="محددة"?b.page:1,ends,true);
  if(!anchors.has(item.tableAnchor))continue;
  const group=followers.get(item.tableAnchor)||[];
  group.push(item);followers.set(item.tableAnchor,group);moved.add(b.id)
 }
 // A narrow flowing summary can share the row with notes in the opposite column.
 if(!d.summaryBottom&&d.summaryMode!=="الكل"&&followers.size===1&&anchors.size===1){
   const items=[...followers.values()][0];
   const totals=d.blocks.filter(b=>b.type==="totals"&&b.placement==="flow"&&areaOf(b)===zones[1]&&!b.hidden);
   const inner=dimensions(d)[0]-d.left-d.right;
   const t=totals[0];
   if(totals.length===1&&items.every(b=>b.x+b.w*inner/100<=t.x+.01||t.x+t.w*inner/100<=b.x+.01)){
     items.push({...t,tableOffset:Math.min(...items.map(b=>b.tableOffset))});
     moved.add(t.id)
   }
 }
 return renderLayout({...d,blocks:d.blocks.filter(b=>!moved.has(b.id))},doc,s,ctx,followers)
}
function flow(d:LayoutDesign,doc:Doc,s:SystemSettings,ctx:Measure,limits?:Limits,followers?:Followers){
 doc=invoiceColumns(d.invoiceSchema,doc);
 const [width,height]=dimensions(d),inside=width-d.left-d.right;
 let top=d.top+d.head,bottom=height-d.bottom-Math.max(d.footer,d.pageNumbers?6:0);
 if(inside<18||bottom-top<24||Math.min(d.top,d.bottom,d.left,d.right,d.head,d.footer)<0)throw Error("الهوامش أكبر من مساحة الورقة");
 const pages:Paper[]=[],warnings=new Set<string>(),fields=values(doc,s);
 let y=top,page:Paper;
 const next=()=>{if(pages.length>=250)throw Error("تجاوز المستند 250 صفحة، راجع حجم الخط والورقة");if(limits){
   const range=limits(pages.length+1);top=range.start;bottom=range.end;
   if(bottom-top<24)throw Error("قلّل ارتفاع الرأس أو التذييل لإتاحة مساحة للجدول")
  }
  page={width,height,boxes:[],headEnd:top,footStart:bottom};pages.push(page);y=top};
 next();
 const baseEnabled=(b:Block)=>!b.hidden&&({"دائماً":true,"عند الخصم":!!fields["الخصم"],"عند وجود دين":Number(fields["المتبقي"])>0,"عند السداد الكامل":fields["المتبقي"]===0,"عند التقسيط":!!doc.plan?.rows.length,"عند وجود تسديد":!!doc.payments?.rows.length}[b.condition]??true);
 const settlementTarget=d.settlementDisplay&&doc.settlementTimeline&&(d.settlementDesign?.fields.length||selectedSettlementFields(d.settlementFields).length)?d.blocks.find(b=>b.id===d.__settlementTable&&b.type==="table"&&areaOf(b)===zones[1]&&baseEnabled(b)&&source(b,doc).headers.some((_,j)=>!b.columns[j]?.hidden)):undefined;
 const presentation=settlementTarget&&doc.settlementTimeline?settlementTimeline(doc.settlementTimeline):undefined;
 const enabled=(b:Block)=>baseEnabled(b)&&!(presentation&&d.paymentPlacement!=="جدول مستقل"&&b.type==="payments");
 const lines=(b:Block,t:string,w:number)=>{
   ctx.font=font(b,d);const [l,r]=pads(b);
   return b.wrap?wrap(t,Math.max(w-l-r,1),v=>ctx.measureText(v).width+Math.max(0,v.length-1)*(b.tracking||0)):t.split("\n");
 };
 const text=(b:Block)=>{
   if(b.type==="field"&&fields[b.text]==null&&b.hideBlank)return "";
   const t=b.type==="field"?format(fields[b.text]??"",d):b.text.replace(/{{([^{}]+)}}/g,(_,k)=>format(fields[k.trim()]??"",d));
   return !t.trim()&&b.hideBlank?"":b.prefix+t+b.suffix;
 };
 const amount=(v:Cell)=>{
   const val=format(v,d);return !d.currency||!val?val:d.currencyFirst?s.currency+" "+val:val+" "+s.currency
 };
 let cumulative=0;
 function table(b:Block,w:number,x:number,group?:DocumentTableGroup){
   let data=group??source(b,doc);
   if(w<80&&(b.type==="plan"||b.type==="payments")&&data.rows.length){
     data={headers:["البيان","القيمة"],rows:data.rows.flatMap(r=>data.headers.map((k,j)=>[k,r[j]]))};
   }
   const cols=data.headers.map((k,i)=>({i,k,...column(),...b.columns[i]})).filter(c=>!c.hidden).sort((a,b)=>(a.order<0?a.i:a.order)-(b.order<0?b.i:b.order));
   if(!cols.length||(!data.rows.length&&!b.minimum&&!(b.id===settlementTarget?.id&&presentation&&(presentation.steps.length||d.settlementRepeat!=="بعد كل تسديد"))))return;
   const weight=cols.reduce((n,c)=>n+Math.max(.1,c.width),0);
   const withHead=b.header&&(b.type!=="totals"||b.layout==="أفقي");
   function make(row:Cell[],idx:number,head=false){
     let at=x+w;
     const cells=cols.map((c,pos)=>{
       const cw=w*Math.max(.1,c.width)/weight;at-=cw;
       let v=row[c.i]??"";
       const val=head?c.label||c.k:b.type==="totals"&&typeof v==="number"?amount(v):format(v,d);
       const cb={...b,size:c.size||b.size,bold:head||b.bold||c.bold,align:c.align,
        color:head?b.headTextColor||"#ffffff":c.color||b.color,bg:head?b.headColor||d.accent:c.fill||b.bg||(b.stripes&&idx%2?b.stripeColor:"")};
       for(const key of ["col:"+c.i,"row:"+idx,"cell:"+idx+":"+c.i]){
         const style=b.styles?.[key];if(style)Object.assign(cb,Object.fromEntries(Object.entries(style).filter(([,v])=>!!v)))
       }
       const style=b.type==="table"&&!head?doc.lineStyles?.[idx]:undefined;
       if(style){
         cb.size=style.rowFontSize??cb.size;cb.color=style.rowFontColor||cb.color;cb.bg=style.rowBackgroundColor||cb.bg;
         cb.bold=style.rowFontBold??cb.bold;cb.italic=style.rowFontItalic??cb.italic;
         cb.underline=style.rowFontUnderline??cb.underline;cb.strike=style.rowFontStrike??cb.strike;
       }
       return {pos,last:Math.max(data.rows.length,b.minimum)-1,lastCol:cols.length-1,x:at,w:cw,b:cb,lines:lines(cb,val,cw),index:c.i,head,row:idx};
     });
     if(b.merge&&b.merge.split(",").length===3&&idx>=0&&!head&&b.type==="custom"){
       const [r,col,count]=b.merge.split(",").map(Number);
       if(r===idx+1&&col>0&&count>1&&col+count-1<=cells.length){
         const merged=cells.splice(col-1,count),first=merged[0];Object.assign(first,{endPos:merged.at(-1)!.pos});first.x=merged.at(-1)!.x;first.w=merged.reduce((n,c)=>n+c.w,0);
         first.lines=lines(first.b,merged.map(m=>m.lines.join(" ")).join(" "),first.w);cells.splice(col-1,0,first)
       }
     }
     return cells
   }
   type Cells=ReturnType<typeof make>;
   const size=(cells:Cells)=>Math.max(cells[0].head?b.headerHeight:(b.rowSizes?.[cells[0].row]||b.row),...cells.map(c=>c.lines.length*fontSize(c.b)*b.spacing+2*b.pad));
   const header=make(data.headers,-1,true),hh=withHead?size(header):0;
   if(hh+Math.max(b.row,fontSize(b)*b.spacing+2*b.pad)>bottom-top)throw Error("صغّر خط الجدول أو زِد عرض الأعمدة");
   function place(cells:Cells,h:number){for(const c of cells)page.boxes.push({...c,y,h});y+=h}
   // Position a movable table before pagination, so repeated headers and totals
   // share its remaining height instead of translating a finished page.
   if(b.placement==="free"||b.placement==="fixed"){
     const first=Math.max(0,d.top+b.y);
     y=Math.min(limits?Math.max(top,first):first,Math.max(top,bottom-hh-Math.max(b.row,fontSize(b)*b.spacing+2*b.pad)));
   }
   const carry=d.carry&&b.type==="table"&&!group;
   function continued(){
     next();
     if(carry&&bottom-y>hh+18){page.boxes.push({x,w,y,h:7,lines:["المرحّل "+amount(cumulative)],b:{...b,align:"right",size:9}});y+=7}
     if(withHead&&b.repeatHeader){place(header,hh);headerPage=page}
   }
   if(b.type==="totals"&&y>top){
    const need=data.rows.reduce((sum,row,i)=>sum+size(make(row,i)),hh);
    if(need<=bottom-top&&need>bottom-y)next()
   }
   const enhanced=!group&&b.id===settlementTarget?.id?presentation:undefined;
   const explicit=!!(d.paymentPlacement||d.totalsPlacement);
   const positions=placement(d);
   const each=d.settlementRepeat!=="نهاية الكشف";
   const finish=d.settlementRepeat!=="بعد كل تسديد"&&!d.__hasReceiptTotals;
   let started=false,headerPage:Paper|undefined;
   // Measure every label and value separately. The same physical boxes are used by
   // the Studio, paper view, printer and PDF renderer. No receipt is written here.
   function designedPayment(r:ReceiptDesign,display:PaymentDisplay,summary:boolean){
     const visible=r.fields.filter(f=>display.values[f.key]!==undefined);
     if(!visible.length)return;
     const bandW=w*r.width/100,bandX=x+(r.align==="right"?w-bandW:r.align==="center"?(w-bandW)/2:0);
     const pad=Math.min(r.padding,bandW/8),inner=bandW-2*pad;
     const groupId=summary?(b.receiptTotals?"totals-"+b.id:"summary"):String(display.values["رقم التسديد"]||"receipt");
     let serial=0;
     const base:Block={...b,type:"text",text:"",src:"",bg:"",stroke:"",radius:0,angle:0,opacity:1,shadow:false,heading:false,
      pad:Math.min(1,inner/20),padLeft:-1,padRight:-1,padTop:-1,padBottom:-1,spacing:1.3,paragraph:0,tracking:0,
      wrap:true,vertical:"middle",dir:"rtl",customCSS:"",edges:"بدون",borderStyle:"متصل",line:r.lineWidth};
     type Local=Omit<Box,"y"> & {y:number};
     type Segment={cells:Local[];height:number};
     const label=(f:typeof visible[number])=>summary?closingFieldLabel(f.key,f.label,display):f.label;
     const val=(f:typeof visible[number])=>typeof display.values[f.key]==="number"?amount(display.values[f.key]!):format(display.values[f.key]!,d);
     function cell(f:typeof visible[number],part:"label"|"value",style:ReceiptText,left:number,width:number,top=0,minimum=0,edges=""){
       const border=style.edges==="تلقائي"?edges:style.edges==="بدون"?"":style.edges;
       const cb:Block={...base,font:style.font,size:style.size,color:style.color,bg:style.bg,align:style.align,bold:style.bold,
        italic:style.italic,underline:style.underline,stroke:border?r.lineColor:"",edges:border||"بدون"};
       const ls=lines(cb,part==="label"?label(f):val(f),width);
       const h=Math.max(minimum,ls.length*fontSize(cb)*cb.spacing+2*cb.pad);
       return {b:cb,x:left,y:top,w:width,h,lines:ls,receipt:{field:f.key,part,instance:groupId}} satisfies Local
     }
     const segments:Segment[]=[];
     function row(cells:Local[],minimum:number){const height=Math.max(minimum,...cells.map(c=>c.h));segments.push({height,cells:cells.map(c=>({...c,h:height}))})}
     if(summary){
       const title:Block={...base,font:r.fields[0].labelStyle.font,size:r.fields[0].labelStyle.size,bold:true,align:"right",color:r.lineColor};
       const ls=lines(title,"ملخص نهاية الكشف",inner);
       const h=Math.max(r.rowHeight,ls.length*fontSize(title)*title.spacing+2*title.pad);
       segments.push({height:h,cells:[{b:title,x:pad,y:0,w:inner,h,lines:ls,receipt:{part:"background",instance:groupId}}]});
     }
     if(r.mode==="تصميم حر"){
       const cells=visible.flatMap(f=>(r.showLabels?["label","value"] as const:["value"] as const).map(part=>{
         const style=part==="label"?f.labelStyle:f.valueStyle;
         return cell(f,part,style,pad+inner*style.x/100,inner*style.w/100,style.y,style.h)
       }));
       const height=Math.max(r.height,...cells.map(c=>c.y+c.h));
       if(cells.some((a,i)=>cells.slice(i+1).some(c=>a.x<c.x+c.w-.01&&a.x+a.w>c.x+.01&&a.y<c.y+c.h-.01&&a.y+a.h>c.y+.01)))warnings.add("بعض حقول التسديد في التصميم الحر متداخلة؛ راجع مواقعها وأحجامها.");
       segments.push({height,cells});
     }else if(r.mode==="جدول عمودي"){
       for(const [i,f] of visible.entries()){
         const lw=r.showLabels?inner*r.labelWidth/100:0,edges=r.horizontal&&i<visible.length-1?"أسفل":"";
         const cells=[cell(f,"value",f.valueStyle,pad+(r.valueFirst?lw:0),inner-lw,0,0,edges+(r.vertical&&r.showLabels?(edges?" ":"")+(r.valueFirst?"يسار":"يمين"):""))];
         if(r.showLabels)cells.push(cell(f,"label",f.labelStyle,pad+(r.valueFirst?0:inner-lw),lw,0,0,edges));
         row(cells,f.rowHeight||r.rowHeight)
       }
     }else{
       // Use fewer columns on narrow paper instead of squeezing text to invisibility.
       const columns=Math.max(1,Math.min(r.columns,Math.floor(inner/23)||1));
       for(let at=0;at<visible.length;at+=columns){
         const chunk=visible.slice(at,at+columns),cards=r.mode==="بطاقات",gap=cards?Math.min(r.gap,inner/12):0;
         const pool=inner-(chunk.length-1)*gap,total=chunk.reduce((n,f)=>n+f.weight,0);
         let right=pad+inner;const slots=chunk.map((f,i)=>{
           const cw=pool*f.weight/total;right-=cw;const slot={f,left:right,cw,edge:r.vertical&&i<chunk.length-1?"يسار":""};right-=gap;return slot
         });
         if(cards){
           const pairs=slots.map(({f,left,cw})=>{
             const a=r.showLabels?cell(f,"label",f.labelStyle,left,cw,0,f.labelHeight||r.rowHeight):null;
             const c=cell(f,"value",f.valueStyle,left,cw,a?.h||0,f.rowHeight||r.rowHeight);
             return {a,c,left,cw}
           });
           const head=Math.max(0,...pairs.map(p=>p.a?.h||0)),foot=Math.max(...pairs.map(p=>p.c.h));
           const height=head+foot;
           const cells:Local[]=pairs.flatMap(({a,c,left,cw})=>[
             {b:{...base,type:"rect",bg:"",stroke:r.outer?(r.lineColor||"#00000000"):"#00000000",edges:"يمين يسار أعلى أسفل",radius:Math.min(r.radius,cw/2,height/2)},x:left,w:cw,y:0,h:height,lines:[],receipt:{part:"background",instance:groupId}},
             ...(a?[{...a,h:head}]:[]),{...c,y:head,h:foot}]);
           segments.push({height,cells})
         }else{
           if(r.showLabels)row(slots.map(({f,left,cw,edge})=>cell(f,"label",f.labelStyle,left,cw,0,0,[edge,r.horizontal?"أسفل":""].filter(Boolean).join(" "))),Math.max(r.rowHeight,...chunk.map(f=>f.labelHeight)));
           row(slots.map(({f,left,cw,edge})=>cell(f,"value",f.valueStyle,left,cw,0,0,[edge,r.horizontal&&at+columns<visible.length?"أسفل":""].filter(Boolean).join(" "))),Math.max(r.rowHeight,...chunk.map(f=>f.rowHeight)));
         }
       }
     }
     const capacity=bottom-top-2*pad;
     function draw(parts:Segment[]){
       const height=parts.reduce((n,v)=>n+v.height,0)+2*pad;
       if(y+height>bottom&&y>top)next();
       if(height>bottom-y+.001)throw Error("تصميم التسديد أكبر من مساحة الورقة؛ قلّل الارتفاع أو اختر جدولاً.");
       const instance=groupId+"-"+(++serial);
       const background:Block={...base,type:r.shape==="بيضاوي"?"ellipse":"rect",bg:r.bg,stroke:r.outer?r.lineColor:"#00000000",edges:"يمين يسار أعلى أسفل",radius:Math.min(r.radius,height/2,bandW/2)};
       page.boxes.push({b:background,lines:[],x:bandX,y,w:bandW,h:height,receipt:{part:"background",instance}});
       if(r.image)page.boxes.push({b:{...base,type:"image",src:r.image,fit:r.imageFit},lines:[],x:bandX+pad,y:y+pad,w:inner,h:height-2*pad,receipt:{part:"background",instance}});
       let offset=y+pad;
       for(const part of parts){
         for(const q of part.cells)page.boxes.push({...q,x:bandX+q.x,y:offset+q.y,receipt:q.receipt&&{...q.receipt,instance}});
         offset+=part.height;
       }
       y+=height+Math.min(r.gap,Math.max(0,bottom-y-height));
     }
     if(segments.reduce((n,v)=>n+v.height,0)<=capacity){draw(segments);return}
     if(r.mode==="تصميم حر")throw Error("تصميم التسديد الحر طويل جداً لهذه الورقة؛ قلّل أبعاده أو اختر جدولاً.");
     // Keep each band together when possible. Oversized notes are continued on
     // successive pages without truncation. For long cards use linear fragments.
     let batch:Segment[]=[],used=0;
     for(const segment of segments){
       if(segment.height>capacity){
         if(batch.length){draw(batch);batch=[];used=0}
         const content=segment.cells.filter(q=>q.lines.length);
         for(const q of content){
           const step=fontSize(q.b)*q.b.spacing,limit=Math.max(1,Math.floor((capacity-2*q.b.pad)/step));
           for(let i=0;i<q.lines.length;i+=limit){
             const ls=q.lines.slice(i,i+limit),h=ls.length*step+2*q.b.pad;
             draw([{height:h,cells:[{...q,y:0,h,lines:ls}]}])
           }
         }
       }else{
         if(used+segment.height>capacity&&batch.length){draw(batch);batch=[];used=0}
         batch.push(segment);used+=segment.height;
       }
     }
     if(batch.length)draw(batch)
   }
   function displayPayment(display:PaymentDisplay,summary=false){
     const fallback=display.values["المسدّد"]!==undefined?"المسدّد":"المتبقي بعد التسديد";
     if(d.settlementDesign){
       const r=d.settlementDesign;
       // If only transaction-specific fields (date, method, etc.) are selected,
       // still provide an honest closing total rather than silently omitting it.
       const effective=summary&&!r.fields.some(f=>display.values[f.key]!==undefined)
         ?{...r,fields:closingFields.map((k,i)=>receiptField(k,i,d))}
         :explicit&&!r.fields.some(f=>display.values[f.key]!==undefined)?{...r,fields:[receiptField(fallback,0,d)]}:r;
       designedPayment(effective,display,summary);return
     }
     let fields=selectedSettlementFields(d.settlementFields).filter(k=>display.values[k]!==undefined);
     if(summary&&!fields.length)fields=closingFields;
     if(explicit&&!fields.length)fields=[fallback];
     if(!fields.length)return;
     const style={...b,align:"center",bold:d.settlementBold,size:Math.max(6,Math.min(30,d.settlementSize)),font:d.settlementFont||b.font,
      bg:d.settlementBg,color:d.settlementColor,stroke:d.settlementBorder,radius:Math.max(0,Math.min(5,d.settlementRadius)),
      wrap:true,pad:1.5,padLeft:-1,padRight:-1,padTop:-1,padBottom:-1,spacing:1.35,heading:false,angle:0,opacity:1};
     const items=fields.map(k=>(summary?closingFieldLabel(k,k,display):k)+" : "+(typeof display.values[k]==="number"?amount(display.values[k]!):format(display.values[k]!,d)));
     if(summary)items.unshift("ملخص نهاية الكشف");
     const gap=Math.max(0,Math.min(6,d.settlementGap));
     const inline=d.settlementLayout==="داخل الجدول";
     const count=d.settlementLayout==="أفقي"?Math.max(1,Math.min(3,Math.floor(w/40))):1;
     const chunks=inline?[ [items.join("  •  ")] ]:Array.from({length:Math.ceil(items.length/count)},(_,i)=>items.slice(i*count,(i+1)*count));
     for(const chunk of chunks){
       const cw=(w-gap*(chunk.length-1))/chunk.length;
       const cells=chunk.map((t,i)=>({b:{...style,radius:inline?0:style.radius,align:inline?"right":"center"},x:x+w-(i+1)*cw-i*gap,w:cw,lines:lines(style,t,cw),receipt:{part:"background" as const,instance:summary?"summary":String(display.values["رقم التسديد"]||"receipt")}}));
       const step=fontSize(style)*style.spacing;
       const height=Math.max(b.row,...cells.map(q=>q.lines.length*step+2*style.pad));
       if(y+height>bottom&&y>top)next();
       if(height>bottom-y){
         // Allow long labels or narrow thermal paper without clipping.
         const available=Math.max(1,Math.floor((bottom-top-2*style.pad)/step));
         let at=0;
         const longest=Math.max(...cells.map(q=>q.lines.length));
         while(at<longest){
           const part=Math.min(available,longest-at),h=part*step+2*style.pad;
           if(y+h>bottom&&y>top)next();
           if(h>bottom-y)throw Error("صغّر خط التسديدات أو وسّع الورقة");
           cells.forEach(q=>page.boxes.push({...q,y,h,lines:q.lines.slice(at,at+part)}));y+=h;at+=part;
         }
       }else{cells.forEach(q=>page.boxes.push({...q,y,h:height}));y+=height}
       y+=gap;
     }
     if(summary) y+=gap;
   }
   // Standalone totals must work even before the author inserts an item table.
   if(b.type==="totals"&&b.receiptTotals&&d.settlementDesign&&doc.settlementTimeline){
     const timeline=settlementTimeline(doc.settlementTimeline);
     const values={...timeline.summary.values};
     // Keep monetary totals authoritative; selected receipt details follow the
     // same filtered, chronological sequence as the payments between items.
     const receipts=timeline.steps.filter(step=>step.kind==="payment");
     for(const {key} of d.settlementDesign.fields){
       if(values[key]!==undefined||d.paymentPlacement==="إخفاء التسديدات")continue;
       values[key]=receipts.map(({display})=>{
         const value=display.values[key];
         return typeof value==="number"?amount(value):value??"—";
       }).join("\n")||"—";
     }
     designedPayment(d.settlementDesign,{values},true);
     return;
   }
   const bandStyle:Block={...b,align:"right",bold:true,heading:false,bg:b.stripeColor||"#eff5fb",color:d.accent,stroke:"",radius:0,angle:0,pad:1.5,padTop:-1,padBottom:-1,padLeft:-1,padRight:-1};
   const band=(label:string,style=bandStyle)=>{
     const ls=lines(style,label,w),h=Math.max(b.row,ls.length*fontSize(style)*style.spacing+2*style.pad);
     return {b:style,x,w,h,lines:ls};
   };
   const heading=group?band(group.heading):undefined;
   const summary=group?band(group.summaryLabel+": "+amount(group.summaryValue),{...bandStyle,align:"right",bg:b.stripeColor||"#eff5fb"}):undefined;
   if(heading){
     const firstRow=data.rows.length?size(make(data.rows[0],0)):0;
     const need=heading.h+hh+Math.min(firstRow,Math.max(b.row,bottom-top-heading.h-hh));
     if(y+need>bottom&&y>top)next();
     if(y+heading.h+hh>bottom)throw Error("مساحة عنوان العملية غير كافية");
     page.boxes.push({...heading,y});y+=heading.h;
   }
   const sequence=enhanced&&each?enhanced.steps:Array.from({length:data.rows.length},(_,index)=>({kind:"item" as const,index,amount:0}));
   const actual=sequence.concat(Array.from({length:Math.max(0,b.minimum-data.rows.length)},(_,j)=>({kind:"item" as const,index:data.rows.length+j,amount:0})));
   for(const movement of actual){
     if(movement.kind==="payment"){
       if(!explicit)displayPayment(movement.display);
       else if(positions.each||positions.payment==="بين الأصناف")
         displayPayment(receiptPart(movement.display,positions.payment==="بين الأصناف",positions.each));
       continue
     }
     const i=movement.index;
     const row=data.rows[i]||[],cells=make(row,i),h=size(cells);
     const keep=summary&&i===data.rows.length-1&&h+summary.h+hh<=bottom-top?summary.h:0;
     if(started&&keep&&y+h+keep>bottom&&y>top)continued();
     if(!started||headerPage!==page&&b.repeatHeader&&withHead){if(y+hh+h>bottom&&y>top&&!(heading&&!started))next();if(hh){place(header,hh);headerPage=page}started=true}
     else if(y+h>bottom&&(!d.splitRows||bottom-y<fontSize(b)*b.spacing+2*b.pad))continued();
     if(h<=bottom-y)place(cells,h);
     else {
       const line=Math.max(...cells.map(c=>fontSize(c.b)*b.spacing));
       let left=Math.max(...cells.map(c=>c.lines.length));
       while(left>0){
         const n=Math.min(left,Math.floor((bottom-y-2*b.pad)/line));
         if(n<=0)throw Error("مساحة الصف غير كافية");
         place(cells.map(c=>({...c,lines:c.lines.splice(0,n)})),n*line+2*b.pad);
         left-=n;if(left>0)continued()
       }
     }
     const amountIndex=data.headers.indexOf("الفرق");
     const last=row[amountIndex>=0?amountIndex:data.headers.length-1];if(typeof last==="number")cumulative+=last
   }
   if(summary){
     if(y+summary.h>bottom&&y>top)next();
     page.boxes.push({...summary,y});y+=summary.h;
   }
   if(enhanced&&explicit&&positions.payment==="نهاية الجدول"){
     for(const step of enhanced.steps)if(step.kind==="payment")displayPayment(receiptPart(step.display,true,false));
   }
   if(enhanced&&finish)displayPayment(enhanced.summary,true);
   if(enhanced&&each&&enhanced.warning){
     warnings.add(enhanced.warning);
     const notice={...b,align:"right",bg:"",stroke:"",color:"#8a4b13",bold:false,size:9,pad:1};
     const ls=lines(notice,enhanced.warning,w),h=ls.length*fontSize(notice)*notice.spacing+2*notice.pad;
     if(y+h>bottom&&y>top)next();
     if(h<=bottom-y){page.boxes.push({b:notice,x,y,w,h,lines:ls});y+=h}
   }
   if(b.type==="custom"&&b.merge?.split(",").length===4){
    const [r,c,n,m]=b.merge.split(",").map(Number);
    const pieces=pages.flatMap(p=>p.boxes.filter(z=>z.b.id===b.id&&z.row!>=r-1&&z.row!<r-1+m&&z.pos!>=c-1&&z.pos!<c-1+n));
    const sheet=pages.find(p=>p.boxes.includes(pieces[0]));
    if(!sheet||pieces.length!==m*n||pieces.some(z=>!sheet.boxes.includes(z)))warnings.add("حدّد خلايا ضمن صفحة واحدة للدمج");
    else{
     const first=pieces[0],left=Math.min(...pieces.map(z=>z.x)),h=Math.max(...pieces.map(z=>z.y+z.h))-first.y;
     const w=first.x+first.w-left;
     const content=lines(first.b,pieces.map(z=>z.lines.join(" ")).filter(Boolean).join(" "),w);
     if(content.length*fontSize(first.b)*first.b.spacing+2*first.b.pad>h)warnings.add("زِد ارتفاع الصفوف لدمج المحتوى");
     else{
      Object.assign(first,{x:left,w,h,lines:content,endPos:c+n-2,endRow:r+m-2});
      const remove=new Set(pieces.slice(1));sheet.boxes=sheet.boxes.filter(z=>!remove.has(z))
     }
    }
   }
   y+=b.gap
 }
 function element(b:Block,fixed:boolean){
   const w=inside*Math.min(100,Math.max(1,b.w))/100,x=Math.max(0,Math.min(width-w,d.left+b.x));
   if(b.type==="break"){next();return}
   if(b.type==="table"&&doc.tableGroups?.length){
     doc.tableGroups.forEach((group,index)=>{
       // A common schema permits full customization. Preserve the selected
       // labels, column visibility/order, widths and styles on every group.
       if(group.headers.length===doc.headers.length&&group.headers.every((h,j)=>h===doc.headers[j])){
         table({...b,placement:index===0?b.placement:"flow",minimum:0,only:"",gap:Math.max(3,b.gap)},w,x,group);
         return;
       }
       // Map template formatting by column meaning; the new quantity-of-change
       // column has no corresponding old index and receives a sensible default.
       const aliases:Record<string,string>={"سعر المفرد":"السعر قبل","مبلغ المرتجع":"الفرق","مبلغ الإضافة":"الفرق","فرق المبلغ":"الفرق","المبلغ الدائن":"الفرق","البيان":"الصنف","الكمية":"الكمية قبل"};
       const columns:Block["columns"]={},styles:Block["styles"]={};
       group.headers.forEach((label,j)=>{
         const oldIndex=doc.headers.indexOf(aliases[label]||label),old=b.columns[oldIndex];
         columns[j]={...column(),width:j===0?2.3:1,align:j===0?"right":"center",...old,label:"",order:-1,hidden:false};
         if(oldIndex>=0&&b.styles?.["col:"+oldIndex])styles["col:"+j]=b.styles["col:"+oldIndex];
       });
       table({...b,placement:index===0?b.placement:"flow",columns,styles,minimum:0,rowSizes:{},only:"",merge:"",gap:Math.max(3,b.gap)},w,x,group);
     });
     return
   }
   if(tables.includes(b.type)){table(b,w,x);return}
   const t=text(b),isText=["text","field"].includes(b.type);
   if(isText&&!t&&b.hideBlank)return;
   if(["image","logo","signature","stamp"].includes(b.type)&&!b.src&&!(b.type==="logo"&&s.logoUrl))return;
   const l=isText?lines(b,t,w):[t],step=fontSize(b)*b.spacing;
   const [,,pt,pb]=pads(b);
   const h=Math.max(["image","logo","signature","stamp"].includes(b.type)?Math.min(b.h,bottom-top):b.h,isText?l.length*step+pt+pb+Math.max(0,l.length-1)*(b.paragraph||0):0);
   if(fixed){
     const floating=b.placement==="free";
     const at=floating?Math.max(limits?page.headEnd!:0,Math.min((limits?page.footStart!:height)-h,d.top+b.y)):b.placement==="footer"?height-d.bottom-h-b.y:d.top+b.y;
     if(floating&&d.auto)page.height=Math.min(height,Math.max(page.height,at+h+d.bottom+d.footer));
     if(at<0||at+h>height)warnings.add("عنصر ثابت خارج الورقة");
     if(!floating&&page.boxes.some(q=>q.x<x+w&&q.x+q.w>x&&q.y<at+h&&q.y+q.h>at)&&isText)warnings.add("راجع تداخل العناصر الثابتة");
     page.boxes.push({b,x,y:at,w,h,lines:l});return
   }
   if(y+h>bottom&&y>top)next();
   if(h>bottom-top&&isText){
     const count=Math.floor((bottom-top-pt-pb)/(step+(b.paragraph||0)));
     if(count<1)throw Error("النص يتجاوز حجم الورقة");
     while(l.length){const ls=l.splice(0,count),part=ls.length*(step+(b.paragraph||0))+pt+pb;page.boxes.push({b,x,y,w,h:part,lines:ls});y+=part;if(l.length)next()}
   }else{
     if(h>bottom-top)warnings.add("ارتفاع عنصر أكبر من الصفحة");
     page.boxes.push({b,x,y,w,h,lines:l});y+=h
   }
   y+=b.gap
 }
 function afterTable(items:Block[]){
   // Measure each element independently so side-by-side items retain their X and Y offsets.
   const parts=items.filter(enabled).map(b=>{
     const item={...b,placement:"flow",y:0};
     const measured=flow({...d,auto:false,top:0,bottom:0,head:0,footer:0,pageNumbers:false,blocks:[item]},doc,s,ctx);
     const boxes=measured.pages[0].boxes;
     return {b,boxes,offset:Math.max(0,b.tableOffset),h:Math.max(0,...boxes.map(q=>q.y+q.h)),split:measured.pages.length>1}
   }).filter(v=>v.boxes.length).sort((a,b)=>a.offset-b.offset);
   // A wrapped caption pushes later content in its column, without moving a parallel column.
   for(const [i,v] of parts.entries()){
     if(!["text","field"].includes(v.b.type))continue;
     const first=v.boxes[0];
     for(const below of parts.slice(i+1)){
       const other=below.boxes[0];
       if(below.offset>=v.offset+v.b.h-.01&&first.x<other.x+other.w-.01&&other.x<first.x+first.w-.01)
         below.offset=Math.max(below.offset,v.offset+v.h);
     }
   }
   parts.sort((a,b)=>a.offset-b.offset);
   let previous=0;
   for(let i=0;i<parts.length;){
     const first=parts[i],start=first.offset;
     let end=start+first.h,j=i+1;
     while(j<parts.length&&parts[j].offset<end-.001){
       end=Math.max(end,parts[j].offset+parts[j].h);j++
     }
     const gap=Math.max(0,start-previous);
     if(y+gap+end-start>bottom&&y>top)next();
     if(y+gap+end-start<=bottom)y+=gap;
     if(y+end-start>bottom||parts.slice(i,j).some(v=>v.split)){
       for(const {b} of parts.slice(i,j))element({...b,placement:"flow"},false);
     }else{
       for(const {b,boxes,offset} of parts.slice(i,j)){
         for(const q of boxes)page.boxes.push({...q,b:{...q.b,placement:b.placement,y:b.y},y:y+offset-start+q.y});
       }
       y+=end-start;
     }
     previous=end;i=j
   }
 }
 const active=d.blocks.filter(enabled);
 for(const b of active)if(b.placement==="flow"||(b.placement==="free"&&b.repeat!=="محددة")||tables.includes(b.type)){
   element(b,false);
   const attached=followers?.get(b.id);
   if(attached){
     if(page.boxes.some(q=>q.b.id===b.id))y-=b.gap;
     afterTable(attached);y+=b.gap
   }
 }
 if(d.auto&&pages.length){
   const last=pages.at(-1)!;last.height=Math.min(height,Math.max(40,y+d.bottom+Math.max(d.footer,d.pageNumbers?6:0)));
 }
 for(const [i,p] of pages.entries()){
   page=p;
   for(const a of active){
    if(a.placement!=="free"||tables.includes(a.type))continue;
    if(i&&pages[i-1].boxes.some(q=>q.b.id===a.id))continue;
    const group=p.boxes.filter(q=>q.b.id===a.id);
    if(!group.length)continue;
    const dy=(limits?Math.max(p.headEnd!,Math.min(p.footStart!-group[0].h,d.top+a.y)):d.top+a.y)-group[0].y;
    for(const box of group){
     box.y+=dy;
     if(d.auto)p.height=Math.min(height,Math.max(p.height,box.y+box.h+d.bottom+d.footer));
     if(box.y<0||box.y+box.h>p.height+.01)warnings.add("عنصر خارج الورقة، راجع موقعه")
    }
   }
   for(const b of active)if(b.placement==="free"&&b.repeat==="محددة"&&!tables.includes(b.type)&&b.page===i+1)element(b,true);
   for(const b of active)if(b.placement!=="flow"&&b.placement!=="free"&&!tables.includes(b.type)&&
     (b.repeat==="الكل"||b.repeat==="الأولى"&&!i||b.repeat==="الأخيرة"&&i===pages.length-1||b.repeat==="محددة"&&b.page===i+1)){
      element(b,true);const q=p.boxes.at(-1);if(q?.b===b&&b.placement==="footer")q.y-=height-p.height;
   }
 }
 return {pages,warnings:[...warnings]};
}

// Measure reusable bands independently. Their content never advances the item cursor.
function renderLayout(d:Design,doc:Doc,s:SystemSettings,ctx:Measure,followers?:Followers){
 if(!d.sections)return flow(d,doc,s,ctx,undefined,followers);
 const [width,height]=dimensions(d);
 const warnings=new Set<string>();
 const numberRoom=numberSpace(d);
 const body=d.blocks.filter(b=>areaOf(b)===zones[1]&&b.type!=="totals");
 function band(blocks:Block[],footer=false){
  const boxes:Box[]=[];
  let cursor=0;
  for(const b of blocks){
   if(b.type==="break")continue;
   const one=flow({...d,settlementDisplay:false,auto:false,head:0,footer:0,top:0,bottom:0,pageNumbers:false,blocks:[{...b,placement:"flow",y:0}]},doc,s,ctx);
   one.warnings.forEach(w=>warnings.add(w));
   if(one.pages.length>1)throw Error("محتوى المنطقة أكبر من الورقة، قلّل حجمه أو انقله إلى وسط الصفحة");
   const parts=one.pages[0].boxes;
   if(!parts.length)continue;
   const h=Math.max(...parts.map(q=>q.y+q.h));
   const offset=b.placement==="flow"?cursor:Math.max(0,b.y);
   for(const q of parts)boxes.push({...q,y:footer?-offset-h+q.y:offset+q.y});
   cursor=Math.max(cursor,offset+h+b.gap)
  }
  return {boxes,size:Math.max(0,...boxes.map(q=>footer?-q.y:q.y+q.h))}
 }
 const head=band(d.blocks.filter(b=>areaOf(b)===zones[0]));
 const foot=band(d.blocks.filter(b=>areaOf(b)===zones[2]).reverse(),true);
 const summary=band(d.blocks.filter(b=>areaOf(b)===zones[1]&&b.type==="totals").map(b=>({...b,placement:"flow"})));
 const repeat=d.summaryMode==="الكل",sumSpace=summary.size?summary.size+2:0;
 const headerH=Math.max(d.head,head.size),footerH=Math.max(d.footer,foot.size+numberRoom);
 const header=(n:number,total:number)=>matches(d.headMode,d.headPages,n,total);
 const footer=(n:number,total:number)=>matches(d.footMode,d.footPages,n,total);
 const start=(n:number,total:number)=>d.top+(header(n,total)?headerH:0);
 const end=(n:number,total:number)=>height-d.bottom-(footer(n,total)?footerH:numberRoom);
 // Last-page-only bands are fitted once the number of item pages is known.
 const base=flow({...d,auto:false,head:0,footer:0,pageNumbers:false,blocks:body},doc,s,ctx,n=>({
  start:start(n,Infinity),end:end(n,Infinity)-(repeat?sumSpace:0)
 }),followers);
 const pages=base.pages;
 base.warnings.forEach(w=>warnings.add(w));
 const used=(p:Paper)=>p.boxes.reduce((v,q)=>Math.max(v,q.y+q.h),p.headEnd??d.top);
 const n=pages.length,last=pages[n-1];
 const shift=start(n,n)-(last.headEnd??d.top);
 if(used(last)+shift+sumSpace>end(n,n)+.001){
  const next=n+1;
  if(start(next,next)+sumSpace>end(next,next)||next>250)throw Error("الملخص والرأس والتذييل لا تتسع في صفحة واحدة");
  const fresh:Paper={width,height,boxes:[],headEnd:start(next,next)};
  // Keep the final row of linked elements together when a last-page footer needs room.
  if(followers?.size){
    const linked=new Set([...followers.values()].flat().map(b=>b.id));
    const tail=last.boxes.filter(q=>linked.has(q.b.id));
    if(tail.length){
      const lo=Math.min(...tail.map(q=>q.y)),hi=Math.max(...tail.map(q=>q.y+q.h));
      if(hi>=used(last)-.001&&start(next,next)+hi-lo+sumSpace<=end(next,next)){
        last.boxes=last.boxes.filter(q=>!linked.has(q.b.id));
        fresh.boxes=tail.map(q=>({...q,y:start(next,next)+q.y-lo}))
      }
    }
  }
  pages.push(fresh)
 }else if(shift){
  last.boxes.forEach(q=>q.y+=shift);last.headEnd=start(n,n)
 }
 const total=pages.length;
 pages.forEach((p,i)=>{
  const num=i+1,showSum=repeat||num===total;
  const tail=footer(num,total)?footerH:numberRoom;
  const after=used(p);
  if(d.auto&&num===total)p.height=Math.min(height,Math.max(40,after+(showSum?sumSpace:0)+tail+d.bottom));
  p.headEnd=start(num,total);p.footStart=p.height-d.bottom-tail;
  const at=(box:Box,offset:number)=>({...box,y:box.y+offset});
  if(header(num,total))p.boxes.unshift(...head.boxes.map(q=>at(q,d.top)));
  if(showSum)p.boxes.push(...summary.boxes.map(q=>at(q,d.summaryBottom?p.footStart!-summary.size:after+2)));
  if(footer(num,total))p.boxes.push(...foot.boxes.map(q=>at(q,p.height-d.bottom-numberRoom)))
 });
 return {pages,warnings:[...warnings]}
}
