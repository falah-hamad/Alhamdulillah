export const none="#00000000";
export function splitPaint(value:string){
 const parts=/^(linear|radial)-gradient\((?:(\d{1,3})deg|circle), *(#[0-9a-f]{6}(?:[0-9a-f]{2})?), *(#[0-9a-f]{6}(?:[0-9a-f]{2})?)\)$/i.exec(value);
 return parts?{mode:parts[1],angle:Number(parts[2]||90),a:parts[3],b:parts[4]}:
 {mode:"solid",angle:90,a:value||"#ffffff",b:"#2563eb"}
}
export function joinPaint({mode,angle,a,b}:ReturnType<typeof splitPaint>){
 return mode==="solid"?a:mode==="linear"?`linear-gradient(${angle}deg, ${a}, ${b})`:`radial-gradient(circle, ${a}, ${b})`
}
export function brush(ctx:CanvasRenderingContext2D,value:string,w:number,h:number){
 const {mode,angle,a,b}=splitPaint(value);
 if(mode==="solid")return value||none;
 const x=w/2,y=h/2,t=angle*Math.PI/180,u=Math.sin(t),v=-Math.cos(t),r=Math.abs(x*u)+Math.abs(y*v);
 const g=mode==="linear"?ctx.createLinearGradient(x-u*r,y-v*r,x+u*r,y+v*r):ctx.createRadialGradient(x,y,0,x,y,Math.hypot(x,y));
 g.addColorStop(0,a);g.addColorStop(1,b);return g
}
export function wheel(h:number,s:number,v:number){
 const channel=(n:number)=>{
  const k=(n+h/60)%6;
  return Math.round(255*v*(1-s*Math.max(0,Math.min(k,4-k,1)))).toString(16).padStart(2,"0")
 };
 return "#"+channel(5)+channel(3)+channel(1)
}
