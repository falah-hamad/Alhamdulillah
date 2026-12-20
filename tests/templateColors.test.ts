import {test} from "node:test";
import assert from "node:assert/strict";
import {brush,joinPaint,splitPaint,wheel,none} from "../src/studio/colors";
import {preset,parseDesign} from "../src/studio/model";
test("wheel and fully transparent selection",()=>{
 assert.deepEqual([0,120,240].map(h=>wheel(h,1,1)),["#ff0000","#00ff00","#0000ff"]);
 assert.equal(wheel(90,0,1),"#ffffff");
 assert.equal(joinPaint(splitPaint(none)),"#00000000")
});
for(const mode of ["linear","radial"])test(mode+" gradient survives template storage and paints both stops",()=>{
 const d=preset("sales"),v=joinPaint({mode,a:"#090abc80",b:none,angle:45});
 d.background=v;d.blocks[0].bg=v;d.blocks[0].shadowColor=none;
 const restored=parseDesign(JSON.stringify(d));
 assert.equal(restored.background,v);assert.equal(restored.blocks[0].bg,v);
 assert.equal(restored.blocks[0].shadowColor,none);
 const colors:string[]=[];
 const mock={addColorStop:(_:number,c:string)=>colors.push(c)};
 const ctx={createLinearGradient:()=>mock,createRadialGradient:()=>mock} as unknown as CanvasRenderingContext2D;
 brush(ctx,v,100,60);assert.deepEqual(colors,["#090abc80",none]);
});
