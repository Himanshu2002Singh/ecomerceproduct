import assert from 'node:assert/strict';
import test from 'node:test';
import { checkoutAddressSelectionSchema, orderPlacementSchema } from '../../backend/dist/validators/schemas.js';

const address={fullName:'Mira Shah',phone:'+91 98765 43210',addressLine1:'12 Green Lane',addressLine2:null,city:'Sonipat',state:'Haryana',postalCode:'131001',country:'India',addressType:'HOME' as const};

test('checkout input accepts one validated destination and lets the server select the shipping method',()=>{
  const parsed=checkoutAddressSelectionSchema.parse({address});
  assert.equal(parsed.shippingMethod,undefined);
  assert.equal(parsed.address?.postalCode,'131001');
});

test('checkout rejects missing or ambiguous destinations and malformed addresses',()=>{
  assert.equal(checkoutAddressSelectionSchema.safeParse({}).success,false);
  assert.equal(checkoutAddressSelectionSchema.safeParse({addressId:'address_1',address}).success,false);
  assert.equal(checkoutAddressSelectionSchema.safeParse({address:{...address,phone:'--------'}}).success,false);
});

test('order placement accepts payment and idempotency but rejects browser-supplied line prices or quantities',()=>{
  const input={address,paymentMethod:'COD' as const,saveAddress:false,idempotencyKey:'checkout_request_2026_001'};
  const parsed=orderPlacementSchema.parse(input);
  assert.equal(parsed.shippingMethod,undefined);
  assert.equal(parsed.saveAddress,false);
  assert.equal(orderPlacementSchema.safeParse({...input,items:[{variantId:'v1',quantity:1,priceCents:1}]}).success,false);
  assert.equal(orderPlacementSchema.safeParse({...input,idempotencyKey:'short'}).success,false);
});
