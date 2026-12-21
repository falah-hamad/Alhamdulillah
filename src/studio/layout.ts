import {areaOf,matches,zones,numberSpace} from "./zones";
import type { SystemSettings } from "../types";
import {dimensions,values,column,type Block,type Design,type Doc,type Cell,type DataTable} from "./model";

export type Box={b:Block;x:number;y:number;w:number;h:number;lines:string[];endPos?:number;endRow?:number;pos?:number;last?:number;lastCol?:number;head?:boolean;index?:number;row?:number};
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
   const rows=(doc.totals||[]).filter(([k])=>!b.only||b.only.split("|").includes(k));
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
     extra:{headers:["الوحدة"],rows:doc.rows.map(r=>[r[2]])}};
 }
 return doc;
}
type Measure=Pick<CanvasRenderingContext2D,"measureText"|"font">;
type Limits=(n:number)=>{start:number;end:number};
function flow(d:Design,doc:Doc,s:SystemSettings,ctx:Measure,limits?:Limits){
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
 const enabled=(b:Block)=>!b.hidden&&({"دائماً":true,"عند الخصم":!!fields["الخصم"],"عند وجود دين":Number(fields["المتبقي"])>0,"عند السداد الكامل":fields["المتبقي"]===0,"عند التقسيط":!!doc.plan?.rows.length,"عند وجود تسديد":!!doc.payments?.rows.length}[b.condition]??true);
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
 function table(b:Block,w:number,x:number){
   let data=source(b,doc);
   if(w<80&&(b.type==="plan"||b.type==="payments")&&data.rows.length){
     data={headers:["البيان","القيمة"],rows:data.rows.flatMap(r=>data.headers.map((k,j)=>[k,r[j]]))};
   }
   const cols=data.headers.map((k,i)=>({i,k,...column(),...b.columns[i]})).filter(c=>!c.hidden).sort((a,b)=>(a.order<0?a.i:a.order)-(b.order<0?b.i:b.order));
   if(!cols.length||(!data.rows.length&&!b.minimum))return;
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
   const carry=d.carry&&b.type==="table";
   function continued(){
     next();
     if(carry&&bottom-y>hh+18){page.boxes.push({x,w,y,h:7,lines:["المرحّل "+amount(cumulative)],b:{...b,align:"right",size:9}});y+=7}
     if(withHead&&b.repeatHeader)place(header,hh)
   }
   if(b.type==="totals"&&y>top){
    const need=data.rows.reduce((sum,row,i)=>sum+size(make(row,i)),hh);
    if(need<=bottom-top&&need>bottom-y)next()
   }
   for(let i=0;i<Math.max(data.rows.length,b.minimum);i++){
     const row=data.rows[i]||[],cells=make(row,i),h=size(cells);
     if(!i){if(y+hh+h>bottom&&y>top)next();if(hh)place(header,hh)}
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
     const last=row[doc.headers.length-1];if(typeof last==="number")cumulative+=last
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
 const active=d.blocks.filter(enabled);
 for(const b of active)if(b.placement==="flow"||(b.placement==="free"&&b.repeat!=="محددة")||tables.includes(b.type))element(b,false);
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
export function layout(d:Design,doc:Doc,s:SystemSettings,ctx:Measure){
 if(!d.sections)return flow(d,doc,s,ctx);
 const [width,height]=dimensions(d);
 const warnings=new Set<string>();
 const numberRoom=numberSpace(d);
 const body=d.blocks.filter(b=>areaOf(b)===zones[1]&&b.type!=="totals");
 function band(blocks:Block[],footer=false){
  const boxes:Box[]=[];
  let cursor=0;
  for(const b of blocks){
   if(b.type==="break")continue;
   const one=flow({...d,auto:false,head:0,footer:0,top:0,bottom:0,pageNumbers:false,blocks:[{...b,placement:"flow",y:0}]},doc,s,ctx);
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
 }));
 const pages=base.pages;
 base.warnings.forEach(w=>warnings.add(w));
 const used=(p:Paper)=>p.boxes.reduce((v,q)=>Math.max(v,q.y+q.h),p.headEnd??d.top);
 const n=pages.length,last=pages[n-1];
 const shift=start(n,n)-(last.headEnd??d.top);
 if(used(last)+shift+sumSpace>end(n,n)+.001){
  const next=n+1;
  if(start(next,next)+sumSpace>end(next,next)||next>250)throw Error("الملخص والرأس والتذييل لا تتسع في صفحة واحدة");
  pages.push({width,height,boxes:[],headEnd:start(next,next)})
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
