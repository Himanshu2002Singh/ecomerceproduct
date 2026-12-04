import assert from 'node:assert/strict';
import test from 'node:test';
import { ShippingCalculationType } from '../../backend/node_modules/@prisma/client/index.js';
import { calculateShippingCharge } from '../../backend/dist/services/shipping.js';

test('flat rate uses the configured destination rate or method base charge',()=>{
  assert.equal(calculateShippingCharge({calculationType:ShippingCalculationType.FLAT_RATE,baseChargeCents:990,subtotalCents:1000}),990);
  assert.equal(calculateShippingCharge({calculationType:ShippingCalculationType.LOCATION_BASED,baseChargeCents:500,rateChargeCents:850,subtotalCents:1000}),850);
});

test('free delivery and order thresholds waive delivery exactly when configured',()=>{
  assert.equal(calculateShippingCharge({calculationType:ShippingCalculationType.FREE_SHIPPING,baseChargeCents:990,subtotalCents:1}),0);
  assert.equal(calculateShippingCharge({calculationType:ShippingCalculationType.MINIMUM_ORDER_FREE,baseChargeCents:990,freeShippingOverCents:5000,subtotalCents:4999}),990);
  assert.equal(calculateShippingCharge({calculationType:ShippingCalculationType.MINIMUM_ORDER_FREE,baseChargeCents:990,freeShippingOverCents:5000,subtotalCents:5000}),0);
});

test('a configured free shipping threshold applies to rate-based delivery',()=>{
  assert.equal(calculateShippingCharge({calculationType:ShippingCalculationType.WEIGHT_BASED,baseChargeCents:900,rateChargeCents:1250,freeShippingOverCents:10000,subtotalCents:12000}),0);
  assert.equal(calculateShippingCharge({calculationType:ShippingCalculationType.WEIGHT_BASED,baseChargeCents:900,rateChargeCents:1250,freeShippingOverCents:10000,subtotalCents:9000}),1250);
});
