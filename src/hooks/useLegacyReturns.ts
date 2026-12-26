import {useEffect,useState} from "react";
import {collection,onSnapshot} from "firebase/firestore";
import {db} from "../lib/firebase";
import type {LegacyReturn as Legacy} from "../lib/invoiceViews";

export function useLegacyReturns(uid?:string){
 const [legacy,setLegacy]=useState<Legacy[]>([]);
 useEffect(()=>{
   const key="master-sales-records-"+(uid||"guest");
   try{setLegacy((JSON.parse(localStorage.getItem(key)||"[]") as Legacy[]).filter(r=>r.kind==="return"));}catch{setLegacy([])}
   if(!uid)return;
   return onSnapshot(collection(db,"users",uid,"salesOperations"),snap=>{if(!snap.metadata.hasPendingWrites)setLegacy(snap.docs.map(d=>d.data() as Legacy).filter(r=>r.kind==="return"));},()=>{});
 },[uid]);
 return legacy;
}
