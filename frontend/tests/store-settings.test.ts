import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateTaxBreakdown } from '../../backend/src/services/tax.ts';

test('GST on an intrastate order is split between CGST and SGST',()=>{
 const result=calculateTaxBreakdown({taxableCents:10000,rateBasisPoints:1800,enabled:true,pricesIncludeTax:false,interstate:false});
 assert.equal(result.taxCents,1800);assert.equal(result.snapshot.cgstCents,900);assert.equal(result.snapshot.sgstCents,900);assert.equal(result.snapshot.igstCents,0);
});
test('GST on an interstate order is recorded as IGST',()=>{
 const result=calculateTaxBreakdown({taxableCents:10000,rateBasisPoints:1800,enabled:true,pricesIncludeTax:false,interstate:true});
 assert.equal(result.taxCents,1800);assert.equal(result.snapshot.igstCents,1800);assert.equal(result.snapshot.cgstCents+result.snapshot.sgstCents,0);
});
test('inclusive GST is extracted from the taxable amount and disabled tax is zero',()=>{
 const inclusive=calculateTaxBreakdown({taxableCents:11800,rateBasisPoints:1800,enabled:true,pricesIncludeTax:true,interstate:false});assert.equal(inclusive.taxCents,1800);
 const disabled=calculateTaxBreakdown({taxableCents:10000,rateBasisPoints:1800,enabled:false,pricesIncludeTax:false,interstate:true});assert.equal(disabled.taxCents,0);assert.equal(disabled.snapshot.component,'NONE');
});
