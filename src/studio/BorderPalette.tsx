import React from "react";
import type {Block} from "./model";
import {strokeFor,type Region} from "./tableEditing";

const paths:Record<string,string>={
 "أعلى":"M3 3H33","أسفل":"M3 29H33","يمين":"M33 3V29","يسار":"M3 3V29",
 "أفقية داخلية":"M3 16H33","عمودية داخلية":"M18 3V29",
 "قطري صاعد":"M3 29L33 3","قطري نازل":"M3 3L33 29"
};
const outer=["أعلى","أسفل","يمين","يسار"],inner=["أفقية داخلية","عمودية داخلية"];
const parts:Record<string,string[]>={"الخارجية":outer,"الداخلية":inner,"الكل":[...outer,...inner],"بلا حدود":[]};
const order=["أعلى","الداخلية","الخارجية","الكل","بلا حدود","عمودية داخلية","أفقية داخلية","يسار","يمين","أسفل"];
type Mark="on"|"off"|"mixed"|"disabled";
export function borderMarks(b:Block,s:Region,last:number,lastCol:number){
 const end=s.t===-2?last:s.t,left=s.l===-2?lastCol:s.l;
 const totals:Record<string,number>={},painted:Record<string,number>={};
 function add(key:string,r:number,c:number,edge:string){
  const stroke=strokeFor(b,r,c,edge,last,lastCol);
  totals[key]=(totals[key]||0)+1;
  if(stroke&&stroke.color!=="transparent"&&!/^#[a-f\d]{6}00$/i.test(stroke.color))painted[key]=(painted[key]||0)+1
 }
 for(let r=s.r;r<=end;r++)for(let c=s.c;c<=left;c++){
  add(r===s.r?"أعلى":"أفقية داخلية",r,c,"أعلى");
  add(c===s.c?"يمين":"عمودية داخلية",r,c,"يمين");
  if(r===end)add("أسفل",r,c,"أسفل");
  if(c===left)add("يسار",r,c,"يسار");
  add("قطري صاعد",r,c,"قطري صاعد");add("قطري نازل",r,c,"قطري نازل")
 }
 const states:Record<string,Mark>={};
 for(const key of [...Object.keys(paths),"الخارجية","الداخلية","الكل"]){
  const keys=parts[key]||[key],n=keys.reduce((v,k)=>v+(totals[k]||0),0),drawn=keys.reduce((v,k)=>v+(painted[k]||0),0);
  states[key]=!n?"disabled":!drawn?"off":n===drawn?"on":"mixed"
 }
 states["بلا حدود"]=states["الكل"]==="off"&&states["قطري صاعد"]==="off"&&states["قطري نازل"]==="off"?"on":"off";
 return states
}
export default function BorderPalette({block,region,last,lastCol,scope,apply,diagonal=false}:{
 block:Block;region:Region;last:number;lastCol:number;scope:string;apply:(edge:string,off:boolean)=>void;diagonal?:boolean
}){
 const marks=borderMarks(block,region,last,lastCol);
 const [label,show]=React.useState("");
 return <div className="ps-border-palette">
  <div role="group" aria-label={"حدود "+scope} dir="ltr" style={{gridTemplateColumns:"repeat("+(diagonal?2:5)+",1fr)"}}>
   {(diagonal?["قطري صاعد","قطري نازل"]:order).map(edge=>{
    const state=marks[edge],active=state==="on";
    return <button type="button" key={edge} aria-label={edge} title={edge} aria-pressed={state==="mixed"?"mixed":active}
      disabled={state==="disabled"} onClick={()=>{show(edge);apply(edge,active&&edge!=="بلا حدود")}}>
     <svg viewBox="0 0 36 32" fill="none" aria-hidden="true">
      <path d="M3 3H33V29H3ZM18 3V29M3 16H33" stroke="#b6c1c8" strokeWidth="1.4" strokeDasharray="2.5 2"/>
      <path d={(parts[edge]||[edge]).map(k=>paths[k]).join(" ")} stroke="#384650" strokeWidth="3.1" strokeLinejoin="round" strokeLinecap="square"/>
     </svg>
    </button>
   })}
  </div>
  <small aria-live="polite">{scope}{label?" · "+label:""}</small>
 </div>
}
