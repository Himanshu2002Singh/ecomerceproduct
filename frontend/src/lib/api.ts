import { staticApi, StaticModeApiError } from '@/lib/staticApi';

export class ApiError extends Error {
  constructor(message: string, public status: number, public details?: unknown) { super(message); }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  if(options.signal?.aborted)throw new DOMException('Request cancelled.','AbortError');
  const backendPath=path.startsWith('/admin/')||path.startsWith('/auth/')||path==='/cart'||path.startsWith('/cart/')||path==='/wishlist'||path.startsWith('/wishlist/')||path.startsWith('/products')||path.startsWith('/categories')||path.startsWith('/storefront/')||path.startsWith('/search/')||path.startsWith('/checkout/')||path.startsWith('/orders')||path.startsWith('/payments/')||path==='/profile'||path.startsWith('/addresses')||path.startsWith('/promotions/')||path.startsWith('/shipping/');
  if(backendPath){
    const base=(import.meta.env.VITE_ADMIN_API_BASE_URL||'http://localhost:5000/api').replace(/\/$/,'');
    const response=await fetch(`${base}${path}`,{method:options.method|| (options.body===undefined?'GET':'POST'),credentials:'include',signal:options.signal,headers:options.body===undefined?undefined:{'Content-Type':'application/json'},body:options.body===undefined?undefined:JSON.stringify(options.body)});
    if(response.status===204)return undefined as T;const payload=await response.json().catch(()=>({error:'The server returned an unreadable response.'}));if(!response.ok)throw new ApiError(payload.error||payload.message||'The request could not be completed.',response.status,payload.details);return payload as T;
  }
  try{return await staticApi<T>(path,options)}catch(error){if(error instanceof StaticModeApiError)throw new ApiError(error.message,error.status);throw error}
}

export async function uploadFile<T>(path:string,file:File,altText?:string):Promise<T>{
  void path;void file;void altText;throw new ApiError('File uploads are unavailable in the static frontend.',503);
}

export const friendlyError = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Please try again.';
