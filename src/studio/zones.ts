import type {Block,Design} from "./model";

export const zones=["رأس الصفحة","وسط الصفحة","تذييل الصفحة"] as const;
export type Zone=typeof zones[number];
export const repeats=["الأولى","الأخيرة","الكل","الزوجية","الفردية","محددة","باستثناء"];
export function matches(mode:string,spec:string,n:number,count:number){
 if(mode==="الأولى")return n===1;
 if(mode==="الأخيرة")return n===count;
 if(mode==="الزوجية")return n%2===0;
 if(mode==="الفردية")return n%2===1;
 const hit=(spec||"").replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16)).replace(/\s*[-–]\s*/g,"-").split(/[,،\s]+/).some(token=>{
  const [a,b=a]=token.split("-").map(Number);
  return a>0&&n>=a&&n<=b
 });
 return mode==="محددة"?hit:mode==="باستثناء"?!hit:true
}
export function areaOf(b:Block):Zone{
 return b.zone===zones[0]||b.zone===zones[2]?b.zone:zones[1]
}
export function enableZones(d:Design):Design{
 if(d.sections)return d;
 const first=d.blocks.findIndex(b=>b.type==="table");
 return {...d,sections:true,blocks:d.blocks.map((b,i)=>{
  const zone=b.placement==="footer"||first>=0&&i===d.blocks.length-1&&b.type==="text"&&b.text==="شكراً لتعاملكم معنا"?zones[2]:b.placement==="fixed"||i<first&&b.placement==="flow"&&!["totals","break"].includes(b.type)?zones[0]:zones[1];
  return {...b,zone}
 })}
}
export function numberText(d:Design,n:number,count:number){
 return d.numberStyle==="رقم فقط"?String(n):d.numberStyle==="صفحة من"?"صفحة "+n+" من "+count:n+" / "+count
}
export function numberSpace(d:Design){
 return d.pageNumbers?Math.max(6,(d.numberSize||9)*.45+2):0
}
