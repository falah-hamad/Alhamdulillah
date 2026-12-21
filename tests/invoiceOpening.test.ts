import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveInvoiceView} from '../src/studio/invoiceDesign';
import {usedFonts} from '../src/studio/invoiceFonts';
import {preset} from '../src/studio/model';

test('missing template blocks allow original receipt without modifying snapshot',()=>{
 const invoice:any={printSnapshot:{design:{}}};
 const settings:any={documentTemplates:{print:[{id:'t',documentKind:'sales',isDefault:true,design:{}}]}};
 assert.equal(resolveInvoiceView(invoice,settings).invalid,true);
 assert.equal(resolveInvoiceView(invoice,settings,'saved').invalid,true);
 assert.deepEqual(resolveInvoiceView(invoice,settings,'builtin'),{snapshot:null,invalid:false});
 assert.deepEqual(invoice.printSnapshot.design,{});
});
test('valid invoice with missing cell style keeps its template and font',()=>{
 const design=preset('sales');
 design.font='Amiri';
 design.blocks[0].styles={'col:1':null} as any;
 const invoice:any={printSnapshot:{design}};
 assert.equal(resolveInvoiceView(invoice,{} as any).snapshot?.design,design);
 assert.ok(usedFonts(design).includes('Amiri'));
});
