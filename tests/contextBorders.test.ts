import test from "node:test";
import assert from "node:assert/strict";
import {block} from "../src/studio/model";
import {pattern} from "../src/studio/tableEditing";
import {borderMarks} from "../src/studio/BorderPalette";

const pen={color:"#223344",style:"متصل",size:.3};
const cell={r:1,t:1,c:1,l:1},whole={r:-1,t:-2,c:0,l:-2};
test("shared edge and mixed column selection",()=>{
 const b=block("table");
 Object.assign(b,pattern(b,cell,"أسفل",pen,true));
 assert.equal(borderMarks(b,cell,3,3)["أسفل"],"off");
 assert.equal(borderMarks(b,{...cell,r:2,t:2},3,3)["أعلى"],"off");
 assert.equal(borderMarks(b,{...whole,c:1,l:1},3,3)["أفقية داخلية"],"mixed");
 assert.equal(borderMarks(b,{...whole,r:1,t:1},3,3)["أسفل"],"mixed");
 assert.equal(borderMarks(b,cell,3,3)["الداخلية"],"disabled");
 assert.equal(borderMarks(b,whole,3,3)["الخارجية"],"on");
});
test("all borders preserve diagonal toggles and explicit clear",()=>{
 const b=block("table");
 for(const edge of ["بلا حدود","قطري صاعد","الكل"])Object.assign(b,pattern(b,whole,edge,pen));
 assert.equal(borderMarks(b,whole,3,3)["قطري صاعد"],"on");
 Object.assign(b,pattern(b,whole,"بلا حدود",pen));
 assert.equal(borderMarks(b,whole,3,3)["بلا حدود"],"on");
});
