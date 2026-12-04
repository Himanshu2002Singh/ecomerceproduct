import { useCallback, useEffect, useState } from 'react';
import { CreditCard, RefreshCw, RotateCw, ShieldCheck } from 'lucide-react';
import { api, friendlyError } from '@/lib/api';

type PaymentData={id:string;gateway:string;status:string;amount_cents:number;currency:string;method:string|null;transaction_id:string|null;paid_at:string|null;refunded_cents:number;transactions:Array<{id:string;type:string;status:string;amount_cents:number;currency:string;gateway_order_id:string|null;gateway_payment_id:string|null;gateway_refund_id:string|null;created_at:string}>;refunds:Array<{id:string;gateway_refund_id:string|null;gateway_payment_id:string;amount_cents:number;currency:string;reason:string;status:string;created_at:string;processed_at:string|null}>};
type PaymentSnapshot={order:{id:string;order_number:string;status:string;payment_status:string;total_cents:number};payment:PaymentData|null;can_retry:boolean};
type RetryResponse={checkout:Record<string,unknown>};
const money=(cents:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(cents/100);
const date=(value:string|null)=>value?new Date(value).toLocaleString('en-IN'):'Awaiting gateway confirmation';
const key=()=>crypto.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`;

export default function PaymentPanel({orderId,paymentMethod}:{orderId:string;paymentMethod:string}){
  const [snapshot,setSnapshot]=useState<PaymentSnapshot|null>(null);const [error,setError]=useState('');const [busy,setBusy]=useState(false);
  const load=useCallback(async()=>{setError('');try{setSnapshot(await api<PaymentSnapshot>(`/payments/orders/${encodeURIComponent(orderId)}/status`))}catch(e){setError(friendlyError(e))}},[orderId]);
  useEffect(()=>{void load()},[load]);
  async function openSession(checkout:Record<string,unknown>){
    const launch=()=>{const Razorpay=(window as unknown as {Razorpay?:new(options:Record<string,unknown>)=>{open:()=>void;on?:(event:string,callback:(data:{error?:{description?:string}})=>void)=>void}}).Razorpay;if(!Razorpay)throw new Error('Secure payment checkout could not load. Try again.');const gateway=new Razorpay({...checkout,handler:async(response:{razorpay_order_id:string;razorpay_payment_id:string;razorpay_signature:string})=>{setBusy(true);try{const result=await api<{verified:boolean}>('/payments/razorpay/verify',{body:response});if(!result.verified)throw new Error('Payment is not confirmed.');await load()}catch(e){setError(friendlyError(e))}finally{setBusy(false)}},modal:{ondismiss:()=>setError('Payment window closed. The order remains pending until verified.')}});gateway.on?.('payment.failed',response=>setError(response.error?.description||'Payment failed. Retry when you are ready.'));gateway.open()};
    if((window as unknown as {Razorpay?:unknown}).Razorpay){launch();return}
    await new Promise<void>((resolve,reject)=>{const existing=document.querySelector<HTMLScriptElement>('script[data-fge-razorpay]');if(existing){if((window as unknown as {Razorpay?:unknown}).Razorpay){resolve();return}existing.addEventListener('load',()=>resolve(),{once:true});existing.addEventListener('error',()=>reject(new Error('Unable to load secure payment.')),{once:true});return}const script=document.createElement('script');script.src='https://checkout.razorpay.com/v1/checkout.js';script.async=true;script.dataset.fgeRazorpay='true';script.onload=()=>resolve();script.onerror=()=>reject(new Error('Unable to load secure payment.'));document.body.appendChild(script)});launch();
  }
  async function retry(){setBusy(true);setError('');try{const response=await api<RetryResponse>(`/payments/orders/${encodeURIComponent(orderId)}/retry`,{body:{idempotencyKey:key()}});await openSession(response.checkout)}catch(e){setError(friendlyError(e))}finally{setBusy(false)}}
  async function refresh(){setBusy(true);await load();setBusy(false)}
  const payment=snapshot?.payment;
  return <div className="payment-panel"><div className="payment-panel-heading"><span className="payment-panel-icon"><CreditCard size={16}/></span><div><strong>Payment status</strong><small>{paymentMethod==='cod'?'Cash on delivery':payment?.gateway==='razorpay'?'Razorpay secure checkout':'Online payment'}</small></div><span className={`payment-state state-${payment?.status||'pending'}`}>{payment?.status||snapshot?.order.payment_status||'pending'}</span></div>
    {paymentMethod==='cod'?<p className="payment-panel-note">Cash on delivery is recorded separately. An administrator can mark collection after payment is received.</p>:<>
      {payment?.transaction_id&&<p className="payment-panel-note">Transaction <strong>{payment.transaction_id}</strong><br/>Verified {date(payment.paid_at)} · {money(payment.amount_cents)} {payment.currency}</p>}
      {(payment?.status==='pending'||payment?.status==='authorized'||payment?.status==='failed')&&<p className="payment-panel-note">{payment.status==='failed'?'The gateway did not complete this attempt. You can retry securely.':'We are checking the gateway for a final result. Your order will be marked paid only after server verification.'}</p>}
      {payment?.refunds.map(refund=><div className="payment-refund-row" key={refund.id}><span>Refund · {refund.status}</span><strong>{money(refund.amount_cents)}</strong><small>{refund.gateway_refund_id||'Awaiting gateway reference'} · {date(refund.processed_at)}</small></div>)}
      {payment?.transactions.slice(0,4).map(transaction=><div className="payment-transaction-row" key={transaction.id}><span>{transaction.type.replaceAll('_',' ')} · {transaction.status}</span><strong>{money(transaction.amount_cents)}</strong><small>{transaction.gateway_payment_id||transaction.gateway_order_id||transaction.gateway_refund_id||date(transaction.created_at)}</small></div>)}
      <div className="payment-panel-actions"><button className="button-secondary" onClick={()=>void refresh()} disabled={busy}><RefreshCw size={13} className={busy?'spin':''}/> Check status</button>{snapshot?.can_retry&&<button className="button-primary" onClick={()=>void retry()} disabled={busy}>{busy?<RefreshCw size={13} className="spin"/>:<RotateCw size={13}/>} Retry payment</button>}<span><ShieldCheck size={13}/> Verified by FGE</span></div>
    </>}
    {error&&<p className="checkout-error" role="alert">{error}</p>}
  </div>;
}
