import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateCart } from '../../backend/dist/services/cart-calculation.js';

test('cart totals use integer paise and calculate item discounts exactly',()=>{
  const summary=calculateCart([
    {quantity:3,priceCents:1999,originalPriceCents:2499,availableQuantity:8,published:true,active:true},
    {quantity:2,priceCents:299,originalPriceCents:null,availableQuantity:3,published:true,active:true},
  ]);
  assert.equal(summary.itemCount,5);
  assert.equal(summary.subtotalCents,6595);
  assert.equal(summary.discountCents,1500);
  assert.equal(summary.estimatedTotalCents,6595);
  assert.equal(summary.shippingCents,null);
  assert.equal(summary.taxCents,null);
  assert.equal(summary.checkoutReady,true);
});

test('cart summary blocks checkout for stock, publication, or pricing issues',()=>{
  const shortStock=calculateCart([{quantity:3,priceCents:500,originalPriceCents:null,availableQuantity:2,published:true,active:true}]);
  const unpriced=calculateCart([{quantity:1,priceCents:null,originalPriceCents:null,availableQuantity:5,published:true,active:true}]);
  const unpublished=calculateCart([{quantity:1,priceCents:500,originalPriceCents:null,availableQuantity:5,published:false,active:true}]);
  assert.equal(shortStock.available,false);assert.equal(shortStock.checkoutReady,false);
  assert.equal(unpriced.pricingComplete,false);assert.equal(unpriced.estimatedTotalCents,null);assert.equal(unpriced.checkoutReady,false);
  assert.equal(unpublished.available,false);assert.equal(unpublished.checkoutReady,false);
});

test('empty carts remain valid and cannot proceed to checkout',()=>{
  const summary=calculateCart([]);
  assert.equal(summary.itemCount,0);assert.equal(summary.subtotalCents,0);assert.equal(summary.available,true);assert.equal(summary.checkoutReady,false);
});
