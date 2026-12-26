import type {Customer,Invoice,Product} from "../types";
type Store=Pick<Storage,"getItem"|"setItem"|"removeItem">;
type EntityMap={customers?:Customer[];invoices?:Invoice[];products?:Product[]};
const key="acc_guest_accounting_mutation_pending_v1";
const entities=["customers","invoices","products"] as const;
export function recoverGuestAccountingMutation(store:Store){
 const raw=store.getItem(key);if(!raw)return;
 const pending=JSON.parse(raw) as EntityMap;
 for(const entity of entities){
  const patches=pending[entity];if(!patches?.length)continue;
  const localKey="acc_guest_"+entity,current=JSON.parse(store.getItem(localKey)||"[]") as (Customer|Invoice|Product)[];
  const map=new Map(patches.map(p=>[p.id,p] as const));
  if([...map.keys()].some(id=>!current.some(c=>c.id===id)))throw Error("تعذر استعادة سجل محاسبي معلّق.");
  store.setItem(localKey,JSON.stringify(current.map(c=>map.get(c.id)||c)));
 }
 store.removeItem(key);
}
export function commitGuestAccountingMutation(store:Store,patches:EntityMap,next:EntityMap){
 if(store.getItem(key))throw Error("أعد فتح التطبيق لاستعادة العملية المعلقة قبل التكرار.");
 const old=new Map(entities.map(e=>[e,store.getItem("acc_guest_"+e)]));
 store.setItem(key,JSON.stringify(patches));
 try{
  for(const e of entities)if(next[e])store.setItem("acc_guest_"+e,JSON.stringify(next[e]));
  store.removeItem(key);
 }catch(error){
  try{for(const e of entities)if(next[e]){const v=old.get(e);if(v==null)store.removeItem("acc_guest_"+e);else store.setItem("acc_guest_"+e,v);}store.removeItem(key);}
  catch{throw Error("تعذر إكمال الحفظ. أعد فتح التطبيق لاستعادة العملية المعلقة.");}
  throw error;
 }
}
