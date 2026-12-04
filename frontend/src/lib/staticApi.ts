import { staticCategories, staticHomepage, staticProducts } from '@/data/staticCatalog';
import type { CartLine, CartSummary } from '@/context/CommerceContext';

const CART_KEY='fge-static-cart-v1';
const WISHLIST_KEY='fge-static-wishlist-v1';
export class StaticModeApiError extends Error {constructor(message:string,public status:number){super(message);this.name='StaticModeApiError'}}
type CartPayload={cartId:string;items:CartLine[];summary:CartSummary};
function read<T>(key:string,fallback:T):T{try{const value=localStorage.getItem(key);return value?JSON.parse(value) as T:fallback}catch{return fallback}}
function write(key:string,value:unknown){try{localStorage.setItem(key,JSON.stringify(value))}catch{/* Static pages remain usable when browser storage is disabled. */}}
function cartPayload(items=read<CartLine[]>(CART_KEY,[])):CartPayload{
  let itemCount=0,subtotalCents=0,pricingComplete=true;
  for(const item of items){itemCount+=item.quantity;if(item.priceCents==null)pricingComplete=false;else subtotalCents+=item.priceCents*item.quantity}
  return {cartId:'static-local-cart',items,summary:{itemCount,subtotalCents,discountCents:0,shippingCents:null,taxCents:null,estimatedTotalCents:pricingComplete?subtotalCents:null,pricingComplete,available:pricingComplete,checkoutReady:false,currency:'INR'}};
}
function productPage(url:URL){
  let rows=[...staticProducts];const params=url.searchParams;const category=params.get('category');const query=params.get('search')?.trim().toLocaleLowerCase();
  if(category)rows=rows.filter(product=>product.category.slug===category);
  if(query)rows=rows.filter(product=>[product.name,product.short_description||'',product.category.name,...(product.search_keywords||[])].join(' ').toLocaleLowerCase().includes(query));
  if(params.get('inStock')==='true')rows=[];
  if(params.get('minPrice')||params.get('maxPrice'))rows=[];
  switch(params.get('sort')){case 'name':rows.sort((a,b)=>a.name.localeCompare(b.name));break;case 'price-asc':case 'price-desc':rows=[];break;case 'newest':rows.reverse();break;default:break}
  const page=Math.max(1,Number(params.get('page'))||1);const pageSize=Math.min(48,Math.max(1,Number(params.get('pageSize'))||12));const total=rows.length;
  return {products:rows.slice((page-1)*pageSize,page*pageSize),page,pageSize,total,pageCount:Math.ceil(total/pageSize)};
}
function methodOf(options:{method?:string;body?:unknown}){return (options.method||(options.body===undefined?'GET':'POST')).toUpperCase()}

export async function staticApi<T>(path:string,options:{method?:string;body?:unknown}={}):Promise<T>{
  const url=new URL(path,'http://static.local');const route=decodeURI(url.pathname);const parts=route.split('/');const last=parts[parts.length-1];const method=methodOf(options);let value:unknown;
  if(route==='/categories'&&method==='GET')value={categories:staticCategories};
  else if(route.startsWith('/categories/')&&method==='GET'){const category=staticCategories.find(row=>row.slug===last);if(!category)throw new StaticModeApiError('Category not found.',404);value={category};}
  else if(route==='/products'&&method==='GET')value=productPage(url);
  else if(route.startsWith('/products/')&&route.endsWith('/related')&&method==='GET'){const slug=parts[parts.length-2];const current=staticProducts.find(product=>product.slug===slug);value={products:staticProducts.filter(product=>product.category_id===current?.category_id&&product.slug!==slug).slice(0,Number(url.searchParams.get('limit'))||4)};}
  else if(route.startsWith('/products/')&&method==='GET'){const product=staticProducts.find(row=>row.slug===last);if(!product)throw new StaticModeApiError('Product not found.',404);value={product};}
  else if(route==='/storefront/homepage'&&method==='GET')value=staticHomepage();
  else if(route==='/storefront/about'&&method==='GET')value={content:null};
  else if(route==='/search/suggestions'&&method==='GET'){const query=(url.searchParams.get('q')||'').toLowerCase();value={suggestions:staticProducts.filter(product=>product.name.toLowerCase().includes(query)).slice(0,5).map(({name,slug})=>({name,slug}))};}
  else if(route==='/cart'&&method==='GET'||route==='/cart/merge'&&method==='POST')value=cartPayload();
  else if(route==='/cart'&&method==='DELETE'){write(CART_KEY,[]);value=cartPayload([]);}
  else if(route==='/cart/items'&&method==='POST'){
    const input=options.body as {variantId?:string;quantity?:number};const product=staticProducts.find(row=>row.variants[0]?.id===input?.variantId);if(!product||product.variants[0].price_cents==null)throw new StaticModeApiError('Product prices and availability have not been confirmed for this static catalogue.',409);
    const items=read<CartLine[]>(CART_KEY,[]);const found=items.find(item=>item.variantId===input.variantId);if(found)found.quantity=Math.min(50,found.quantity+(input.quantity||1));else items.push({variantId:product.variants[0].id,productId:product.id,productSlug:product.slug,productName:product.name,sku:product.sku,packLabel:product.variants[0].pack_label,quantity:input.quantity||1,priceCents:product.variants[0].price_cents,imageUrl:product.images[0]?.image_url,published:true,active:true,availableQuantity:0});write(CART_KEY,items);value=cartPayload(items);
  }
  else if(route.startsWith('/cart/items/')){
    const id=last;let items=read<CartLine[]>(CART_KEY,[]);if(method==='DELETE')items=items.filter(item=>item.variantId!==id);else if(method==='PUT'){const quantity=(options.body as {quantity?:number})?.quantity||1;items=items.map(item=>item.variantId===id?{...item,quantity}:item);}else throw new StaticModeApiError('This cart action is unavailable in static mode.',503);write(CART_KEY,items);value=cartPayload(items);
  }
  else if(route==='/wishlist'&&method==='GET')value={productIds:read<string[]>(WISHLIST_KEY,[])};
  else if(route.startsWith('/wishlist/')&&method==='PUT'){
    const id=last;const saved=(options.body as {saved?:boolean})?.saved===true;const ids=read<string[]>(WISHLIST_KEY,[]).filter(item=>item!==id);if(saved&&staticProducts.some(product=>product.id===id))ids.push(id);write(WISHLIST_KEY,ids);value={productIds:ids};
  }
  else throw new StaticModeApiError('This function is not connected in the static frontend.',503);
  return value as T;
}
