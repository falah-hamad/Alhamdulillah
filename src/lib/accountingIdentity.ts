/** Compare document values, not Firestore's map-key order or representation of
 * optional fields. Array order remains meaningful (lines, receipts, movements).
 * Firestore writes undefined object properties as null in this app. */
export function accountingIdentity(value:unknown):string {
 return JSON.stringify(value,(_key,v)=>v&&typeof v==="object"&&!Array.isArray(v)
  ?Object.fromEntries(Object.keys(v).sort().filter(k=>v[k]!=null).map(k=>[k,v[k]])):v);
}
