import Razorpay from 'razorpay';
import { env } from '../config/env.js';
import { HttpError } from '../utils/http.js';
import { isValidCheckoutSignature, isValidWebhookSignature } from './payment-crypto.js';

export const PAYMENT_GATEWAY='RAZORPAY';
export type GatewayPayment={id:string;order_id:string|null;amount:number;currency:string;status:string;method?:string;created_at?:number};
export type GatewayRefund={id:string;payment_id:string;amount:number;currency:string;status:'pending'|'processed'|'failed';created_at:number};

export function razorpayClient(){
  if(!env.RAZORPAY_KEY_ID||!env.RAZORPAY_KEY_SECRET)throw new HttpError(503,'Online payment is not configured. Contact Fab Green Enterprises.');
  return new Razorpay({key_id:env.RAZORPAY_KEY_ID,key_secret:env.RAZORPAY_KEY_SECRET});
}
export async function createGatewayOrder(amountCents:number,receipt:string,notes:Record<string,string>){
  return razorpayClient().orders.create({amount:amountCents,currency:env.PAYMENT_CURRENCY,receipt,notes});
}
export async function fetchGatewayPayment(paymentId:string){return razorpayClient().payments.fetch(paymentId) as Promise<GatewayPayment>}
export async function fetchGatewayRefund(paymentId:string,refundId:string){return razorpayClient().payments.fetchRefund(paymentId,refundId) as Promise<GatewayRefund>}
export async function createGatewayRefund(paymentId:string,amountCents:number,receipt:string,notes:Record<string,string>){
  return razorpayClient().payments.refund(paymentId,{amount:amountCents,receipt,notes}) as Promise<GatewayRefund>;
}
export async function fetchGatewayOrderPayments(orderId:string){return razorpayClient().orders.fetchPayments(orderId)}

export function verifyCheckoutSignature(orderId:string,paymentId:string,signature:string){
  return isValidCheckoutSignature(orderId,paymentId,signature,env.RAZORPAY_KEY_SECRET);
}
export function verifyWebhookSignature(rawBody:Buffer,signature:string){
  return isValidWebhookSignature(rawBody,signature,env.RAZORPAY_WEBHOOK_SECRET);
}
