import assert from 'node:assert/strict';
import test from 'node:test';
import { businessMetrics, parseReportRange } from '../../backend/dist/services/reports.js';

test('financial reporting separates total discounts from product revenue deductions',()=>{
  const result=businessMetrics({grossSalesCents:50000,discountCents:8000,productDiscountCents:6000,refundCents:4000,paidOrders:2});
  assert.deepEqual(result,{grossSalesCents:50000,discountCents:8000,refundCents:4000,netRevenueCents:40000,averageOrderValueCents:20000});
});

test('report ranges use India business days and derive an equal prior comparison window',()=>{
  const range=parseReportRange({from:'2026-06-01',to:'2026-06-07'});
  assert.equal(range.days,7);
  assert.equal(range.from.toISOString(),'2026-05-31T18:30:00.000Z');
  assert.equal(range.to.toISOString(),'2026-06-07T18:30:00.000Z');
  assert.equal(range.previousFrom.toISOString(),'2026-05-24T18:30:00.000Z');
  assert.equal(range.previousTo.toISOString(),range.from.toISOString());
});

test('report ranges reject invalid dates and periods above 366 days',()=>{
  assert.throws(()=>parseReportRange({from:'2026-02-31',to:'2026-03-01'}),/valid date range/i);
  assert.throws(()=>parseReportRange({from:'2025-01-01',to:'2026-01-02'}),/366-day/i);
});
