import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Leaf, LockKeyhole, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { api, friendlyError } from '@/lib/api';
import './admin.css';
import './admin-overrides.css';

export default function AdminLoginPage(){
  const {user,isAdmin,loading,refreshRole}=useAuth();const [params]=useSearchParams();const navigate=useNavigate();const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  if(loading)return <main className="admin-login-page"><p>Checking secure session…</p></main>;if(user&&isAdmin)return <Navigate to="/admin" replace/>;
  async function submit(event:FormEvent<HTMLFormElement>){event.preventDefault();const form=new FormData(event.currentTarget);setBusy(true);setError('');try{await api('/auth/admin/login',{body:{email:form.get('email'),password:form.get('password'),rememberMe:form.get('remember')==='on'}});await refreshRole();const requested=params.get('returnTo')||'/admin';navigate(requested.startsWith('/admin/')||requested==='/admin'?requested:'/admin',{replace:true})}catch(reason){setError(friendlyError(reason))}finally{setBusy(false)}}
  return <main className="admin-login-page"><div className="admin-login-brand"><span><Leaf size={22}/></span><div>FAB GREEN<small>ENTERPRISES</small></div></div><section className="admin-login-card"><span className="admin-login-shield"><ShieldCheck size={22}/></span><span className="admin-eyebrow">STORE OWNER ACCESS</span><h1>Welcome back.</h1><p>Sign in to manage Fab Green operations.</p><form onSubmit={submit}><label>Email address<input name="email" type="email" required autoComplete="username" maxLength={254}/></label><label>Password<input name="password" type="password" required autoComplete="current-password" maxLength={128}/></label><label className="admin-login-remember"><input name="remember" type="checkbox" defaultChecked/> Keep me signed in</label>{error&&<p className="admin-form-error" role="alert">{error}</p>}<button className="admin-primary-button" disabled={busy}>{busy?'Verifying access…':'Sign in securely'} <ArrowRight size={15}/></button></form><div className="admin-login-security"><LockKeyhole size={14}/> Protected with your FGE administrator account</div></section><Link className="admin-login-back" to="/">← Return to the storefront</Link></main>;
}
