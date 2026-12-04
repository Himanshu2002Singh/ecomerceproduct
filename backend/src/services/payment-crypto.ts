import { createHmac, timingSafeEqual } from 'node:crypto';

function matchesHmac(raw:Buffer,message:string|Buffer,secret:string){
  if(!secret||!raw.length)return false;const expected=createHmac('sha256',secret).update(message).digest();return raw.length===expected.length&&timingSafeEqual(raw,expected);
}
function decodeHex(signature:string){if(!/^[a-fA-F0-9]{64}$/.test(signature))return null;return Buffer.from(signature,'hex')}
export function checkoutSignature(orderId:string,paymentId:string,secret:string){return createHmac('sha256',secret).update(`${orderId}|${paymentId}`).digest('hex')}
export function isValidCheckoutSignature(orderId:string,paymentId:string,signature:string,secret:string){const raw=decodeHex(signature);return raw?matchesHmac(raw,`${orderId}|${paymentId}`,secret):false}
export function webhookSignature(rawBody:Buffer,secret:string){return createHmac('sha256',secret).update(rawBody).digest('hex')}
export function isValidWebhookSignature(rawBody:Buffer,signature:string,secret:string){const raw=decodeHex(signature);return raw?matchesHmac(raw,rawBody,secret):false}
