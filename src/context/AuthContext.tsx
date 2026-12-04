import { createContext, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { api } from '@/lib/api';

export type StoreUser={id:string;email:string;fullName:string;roles:Array<'CUSTOMER'|'ADMIN'>};
type AuthValue={user:StoreUser|null;isAdmin:boolean;loading:boolean;refreshRole:()=>Promise<void>};
const AuthContext=createContext<AuthValue|null>(null);

export function AuthProvider({children}:PropsWithChildren){
  const [user,setUser]=useState<StoreUser|null>(null);const [loading,setLoading]=useState(true);
  const refreshRole=async()=>{try{const result=await api<{user:StoreUser}>('/auth/me');setUser(result.user)}catch{setUser(null)}};
  useEffect(()=>{let live=true;api<{user:StoreUser}>('/auth/me').then(result=>{if(live)setUser(result.user)}).catch(()=>{if(live)setUser(null)}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[]);
  const value=useMemo(()=>({user,isAdmin:user?.roles.includes('ADMIN')||false,loading,refreshRole}),[user,loading]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(){const context=useContext(AuthContext);if(!context)throw new Error('useAuth must be used inside AuthProvider');return context}
