import { api } from '@/lib/api';
import type { Category, Product } from '@/types';

export async function getCategories(){return (await api<{categories:Category[]}>('/categories')).categories}
export async function getCategory(slug:string){return (await api<{category:Category}>(`/categories/${encodeURIComponent(slug)}`)).category}
export interface ProductQuery { category?:string; search?:string; sort?:'name'|'newest'|'price-asc'|'price-desc'|'featured'; featured?:boolean; bestsellers?:boolean; page?:number; pageSize?:number; minPrice?:number; maxPrice?:number; inStock?:boolean }
export interface ProductPage {products:Product[];page:number;pageSize:number;total:number;pageCount:number}
export interface HomepageContent {categories:Category[];featuredProducts:Product[];bestsellerProducts:Product[];newArrivals:Product[];promotions:Array<{title:string;body?:string;imageUrl?:string;href?:string}>;testimonials:Array<{quote:string;name:string;role?:string}>}
export async function getProductPage(options:ProductQuery={}):Promise<ProductPage>{
  const params=new URLSearchParams();for(const [key,value] of Object.entries(options))if(value!==undefined&&value!==false&&value!=='')params.set(key,String(value));
  return api<ProductPage>(`/products${params.size?`?${params}`:''}`);
}
export async function getProducts(options:ProductQuery={}):Promise<Product[]>{return (await getProductPage({...options,page:1,pageSize:48})).products}
export async function getProduct(slug:string):Promise<Product|null>{try{return (await api<{product:Product}>(`/products/${encodeURIComponent(slug)}`)).product}catch(error){if((error as {status?:number}).status===404)return null;throw error}}
export async function getRelatedProducts(slug:string,limit=4):Promise<Product[]>{return (await api<{products:Product[]}>(`/products/${encodeURIComponent(slug)}/related?limit=${limit}`)).products}
export async function getHomepageContent():Promise<HomepageContent>{return api<HomepageContent>('/storefront/homepage')}
export async function getAboutContent(){return (await api<{content:unknown|null}>('/storefront/about')).content}
export async function getSearchSuggestions(q:string){return (await api<{suggestions:Array<{name:string;slug:string}>}>(`/search/suggestions?q=${encodeURIComponent(q)}`)).suggestions}
