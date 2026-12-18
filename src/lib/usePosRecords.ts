import {useEffect, useState} from "react";
import {collection, doc, onSnapshot, query, setDoc, where} from "firebase/firestore";
import {db} from "./firebase";
import {uid, type PosRecord} from "./pos";

export function usePosRecords(account?:string) {
  const scope="master-pos-v1:"+(account || "guest");
  const [device]=useState<string>(()=>{
    const key=scope+":terminal";
    const id=localStorage.getItem(key)||uid();
    localStorage.setItem(key,id);
    return id;
  });
  const [records,setRecords]=useState<PosRecord[]>([]);
  const [ready,setReady]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{
    if(!account){
      const refresh=()=>{
        try {
          const rows=JSON.parse(localStorage.getItem(scope)||"[]");
          if(!Array.isArray(rows))throw Error();
          setRecords(rows);setReady(true);
        }catch{setError("تعذّر قراءة بيانات نقطة البيع المحلية.");}
      };
      refresh();
      window.addEventListener("storage",refresh);
      return ()=>window.removeEventListener("storage",refresh);
    }
    // Owner-scoped documents, one per record so different tills do not replace each other's data.
    return onSnapshot(query(collection(db,"users",account,"settings"),where("posVersion","==",1)), snap=>{
      setRecords(snap.docs.map(d=>d.data().record as PosRecord).filter(Boolean).sort((a,b)=>b.at.localeCompare(a.at)));
      setReady(true);
    },()=>setError("تعذّر تحميل سجلات نقاط البيع. تحقّق من الاتصال وصلاحيات الحساب."));
  },[scope,account]);
  function put(row:PosRecord){
    if(!ready)throw Error("انتظر تحميل بيانات نقطة البيع.");
    if(account){
      void setDoc(doc(db,"users",account,"settings","pos-"+row.id),{posVersion:1,record:JSON.parse(JSON.stringify(row))})
        .catch(()=>setError("لم تكتمل مزامنة عملية نقطة البيع. راجع السجل قبل تكرار العملية."));
    }else{
      const old:PosRecord[]=JSON.parse(localStorage.getItem(scope)||"[]");
      const next=[row,...old.filter(r=>r.id!==row.id)];
      localStorage.setItem(scope,JSON.stringify(next));
      setRecords(next);
    }
  }
  return {device,records,put,error,ready};
}
