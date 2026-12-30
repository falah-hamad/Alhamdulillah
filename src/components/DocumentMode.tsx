import React from "react";
export type DocumentMode="invoice"|"openAccount";

export default function DocumentModePicker({value="invoice",disabled,onChange}:{
  value?:DocumentMode; disabled?:boolean; onChange:(mode:DocumentMode)=>void;
}){
  return <div dir="rtl" className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-2">
    <span className="text-sm font-bold text-slate-700">نمط المستند</span>
    <div role="group" aria-label="نمط المستند" className="flex rounded-xl bg-slate-100 p-1">
      {(["invoice","openAccount"] as const).map(mode=><button key={mode} type="button"
        disabled={disabled} aria-pressed={mode===value}
        onClick={()=>{if(mode!==value)onChange(mode)}}
        className={"rounded-lg px-3 py-2 text-sm font-bold disabled:opacity-60 "+(mode===value?"bg-blue-700 text-white shadow-sm":"text-slate-700")}>
        {mode==="invoice"?"فاتورة":"حساب مفتوح"}
      </button>)}
    </div>
  </div>
}
