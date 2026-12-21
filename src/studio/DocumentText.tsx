import {numberText} from "./zones";
import React from "react";
import {fontSize,pads,type Box,type Paper} from "./layout";
import {fonts,type Design} from "./model";

const color=(v:string)=>/^(#[a-f0-9]{3,8}|[a-z]+|rgba?\([\d., %]+\))$/i.test(v)?v:undefined;
const figures=["image","signature","logo","stamp","qr","barcode","ellipse","rect","line","arrow"];

export function DocumentText({d,page,index,count,print=false,inspect}:{
 d:Design;page:Paper;index:number;count:number;print?:boolean;inspect?:(row:number)=>void
}){
 const root=React.useRef<HTMLDivElement>(null);
 const fallback=!print&&typeof CSS!=="undefined"&&!CSS.supports("width","1cqw");
 const [scale,setScale]=React.useState(1);
 React.useEffect(()=>{
  if(!fallback||!root.current)return;
  const el=root.current,resize=()=>setScale(el.clientWidth/page.width);
  resize();
  const observer=new ResizeObserver(resize);observer.observe(el);return ()=>observer.disconnect()
 },[fallback,page.width]);
 const u=(v:number)=>print?v+"mm":fallback?v*scale+"px":(v*100/page.width)+"cqw";
 const selectable:React.CSSProperties={userSelect:"text",WebkitUserSelect:"text",cursor:"text"};
 function content(q:Box,i:number){
  const {b,x,y,w,h,lines}=q;
  const [l,r,t,bottom]=pads(b),size=fontSize(b);
  const family=fonts.includes(b.font||d.font)?b.font||d.font:"Noto Sans Arabic";
  const textHeight=lines.length*size*b.spacing+Math.max(0,lines.length-1)*b.paragraph;
  const top=b.vertical==="top"?t:b.vertical==="bottom"?h-bottom-textHeight:(h+t-bottom-textHeight)/2;
  const style:React.CSSProperties={...selectable,position:"absolute",left:u(x),top:u(y),width:u(w),height:u(h),
   boxSizing:"border-box",margin:0,border:0,padding:0,opacity:b.opacity,transform:b.angle?"rotate("+b.angle+"deg)":undefined,
   color:d.ink||d.gray&&print&&!b.heading&&!q.head?"#111":color(b.color)||(b.heading?"white":"#17283a"),fontFamily:family+", Noto Sans Arabic, sans-serif",
   fontSize:u(size),lineHeight:u(size*b.spacing),letterSpacing:u(b.tracking||0),fontWeight:b.bold?700:400,fontStyle:b.italic?"italic":"normal",
   direction:b.dir==="ltr"?"ltr":"rtl",textAlign:b.align==="left"?"left":b.align==="center"?"center":"right",
   textShadow:b.shadow?"0 "+u(1)+" "+u(1)+" "+(color(b.shadowColor)||"#0004"):undefined};
  const body=lines.map((line,k)=>{
   const justify=b.align==="justify"&&k<lines.length-1;
   return <div key={k} style={{...selectable,position:"absolute",left:u(l),top:u(top+k*(size*b.spacing+b.paragraph)),width:u(Math.max(.1,w-l-r)),whiteSpace:"pre",textAlignLast:justify?"justify":undefined}}>
    <span style={{...selectable,backgroundColor:color(b.highlight),textDecoration:[b.underline?"underline":"",b.strike?"line-through":""].join(" ").trim()||undefined}}>{line}</span>
   </div>
  });
  if(q.index==null)return <div key={i} style={style}>{body}</div>;
  if(q.head)return <th key={i} scope="col" style={style}>{body}</th>;
  return <td key={i} style={style} onClick={inspect&&b.type==="table"&&q.row!=null?()=>{if(!window.getSelection()?.toString())inspect(q.row!)}:undefined}>{body}</td>
 }
 const nodes:React.ReactNode[]=[];
 for(let i=0;i<page.boxes.length;){
  const q=page.boxes[i];
  if(q.index==null){if(!figures.includes(q.b.type))nodes.push(content(q,i));i++;continue}
  const rows:React.ReactNode[]=[];
  const start=i;
  while(i<page.boxes.length&&page.boxes[i].b.id===q.b.id&&page.boxes[i].index!=null){
   const first=page.boxes[i],cells:React.ReactNode[]=[];
   while(i<page.boxes.length&&page.boxes[i].b.id===q.b.id&&page.boxes[i].index!=null&&page.boxes[i].y===first.y){
    cells.push(content(page.boxes[i],i));i++
   }
   rows.push(<tr key={i}>{cells}</tr>)
  }
  nodes.push(<table key={start} dir="rtl" style={{border:0,borderSpacing:0,margin:0,padding:0,width:0,height:0}}><tbody>{rows}</tbody></table>)
 }
 return <div ref={root} dir="rtl" style={{...selectable,position:"absolute",inset:0,overflow:"hidden",containerType:print?undefined:"inline-size",filter:d.gray&&!print?"grayscale(1)":undefined,WebkitTextSizeAdjust:"100%"}}>
  {nodes}
  {d.pageNumbers&&<div dir={d.numberStyle==="صفحة من"?"rtl":"ltr"} style={{...selectable,position:"absolute",bottom:u(d.bottom),left:u(d.left),right:u(d.right),textAlign:d.numberAlign==="left"?"left":d.numberAlign==="right"?"right":"center",fontSize:u((d.numberSize||9)*.353),lineHeight:u((d.numberSize||9)*.45),color:color(d.numberColor)||"#4e5966"}}>{numberText(d,index+1,count)}</div>}
 </div>
}
