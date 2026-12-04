import assert from 'node:assert/strict';
import test from 'node:test';
import { allocateDiscountAcrossLines, calculateDiscountAmounts, type DiscountLine } from '../../backend/dist/services/promotions.js';

test('percentage promotions use integer paise, respect caps and never exceed eligible value',()=>{
  assert.deepEqual(calculateDiscountAmounts('PERCENT',10,null,200000,5000),{discountCents:20000,shippingDiscountCents:0});
  assert.deepEqual(calculateDiscountAmounts('PERCENT',25,1000,10000,5000),{discountCents:1000,shippingDiscountCents:0});
  assert.deepEqual(calculateDiscountAmounts('PERCENT',100,null,321,5000),{discountCents:321,shippingDiscountCents:0});
});

test('fixed discounts are capped to eligible items and free shipping waives only shipping',()=>{
  assert.deepEqual(calculateDiscountAmounts('FIXED',5000,null,1200,500),{discountCents:1200,shippingDiscountCents:0});
  assert.deepEqual(calculateDiscountAmounts('FREE_SHIPPING',0,null,1200,500),{discountCents:0,shippingDiscountCents:500});
});

test('promotion discounts allocate to eligible lines exactly and leave excluded lines untouched',()=>{
  const makeLine=(lineTotalCents:number):DiscountLine=>({variantId:'v',productId:'p',categoryId:'c',productName:'Product',variantLabel:'Pack',sku:'SKU',imageUrl:null,quantity:1,unitPriceCents:lineTotalCents,originalUnitPriceCents:null,discountCents:0,lineTotalCents});
  const lines=[makeLine(600),makeLine(400),makeLine(900)];
  assert.deepEqual(allocateDiscountAcrossLines(lines,[lines[0],lines[2]],300),[120,0,180]);
  assert.deepEqual(allocateDiscountAcrossLines(lines,[lines[2]],1000),[0,0,900]);
});
