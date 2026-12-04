import { staticApi, StaticModeApiError } from '@/lib/staticApi';

export class ApiError extends Error {
  constructor(message: string, public status: number, public details?: unknown) { super(message); }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  if(options.signal?.aborted)throw new DOMException('Request cancelled.','AbortError');
  try{return await staticApi<T>(path,options)}catch(error){if(error instanceof StaticModeApiError)throw new ApiError(error.message,error.status);throw error}
}

export async function uploadFile<T>(path:string,file:File,altText?:string):Promise<T>{
  void path;void file;void altText;throw new ApiError('File uploads are unavailable in the static frontend.',503);
}

export const friendlyError = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Please try again.';
