import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Activity, BarChart3, Boxes, ChevronLeft, ChevronRight, ClipboardList, CreditCard, FolderTree, LayoutDashboard, Leaf, LogOut, Menu, Package, Settings2, Shield, ShoppingBag, Truck, Users, X, Bell, Tag } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { api, friendlyError } from '@/lib/api';
import './admin.css';

type NavItem={to:string;label:string;icon:typeof LayoutDashboard;end?:boolean};
const groups:Array<{label:string;items:NavItem[]}>= [
  {label:'WORKSPACE',items:[{to:'/admin',label:'Dashboard',icon:LayoutDashboard,end:true},{to:'/admin/customers',label:'Customers',icon:Users},{to:'/admin/payments',label:'Payments',icon:CreditCard}]},
  {label:'CATALOGUE',items:[{to:'/admin/products',label:'Products',icon:Package},{to:'/admin/categories',label:'Categories',icon:FolderTree},{to:'/admin/inventory',label:'Inventory',icon:Boxes}]},
  {label:'ORDERS & DELIVERY',items:[{to:'/admin/orders',label:'Orders',icon:ShoppingBag},{to:'/admin/shipping',label:'Shipping',icon:Truck},{to:'/admin/discounts',label:'Discounts & coupons',icon:Tag}]},
  {label:'BUSINESS',items:[{to:'/admin/reports',label:'Reports & analytics',icon:BarChart3},{to:'/admin/activity',label:'Admin activity',icon:Activity},{to:'/admin/settings',label:'Store settings',icon:Settings2},{to:'/admin/account',label:'Admin account',icon:Shield}]},
];

export function AdminLayout(){
  const [collapsed,setCollapsed]=useState(false);const [mobileOpen,setMobileOpen]=useState(false);const [busy,setBusy]=useState(false);const [error,setError]=useState('');const {user,refreshRole}=useAuth();const navigate=useNavigate();const location=useLocation();
  const current=groups.flatMap(group=>group.items).find(item=>item.end?location.pathname===item.to:location.pathname===item.to||location.pathname.startsWith(`${item.to}/`));
  async function logout(){setBusy(true);setError('');try{await api('/auth/logout',{method:'POST'});await refreshRole();navigate('/admin/login',{replace:true})}catch(e){setError(friendlyError(e))}finally{setBusy(false)}}
  return <div className={`admin-shell ${collapsed?'sidebar-collapsed':''} ${mobileOpen?'mobile-nav-open':''}`}>
    {mobileOpen&&<button className="admin-mobile-scrim" aria-label="Close admin navigation" onClick={()=>setMobileOpen(false)}/>}
    <aside className="admin-sidebar"><div className="admin-brand-row"><Link to="/admin" className="admin-brand"><span><Leaf size={18}/></span><div>FAB GREEN<small>ENTERPRISES</small></div></Link><button className="admin-mobile-close" onClick={()=>setMobileOpen(false)} aria-label="Close navigation"><X size={18}/></button></div>
      <div className="admin-sidebar-label">MANAGEMENT</div>{groups.map(group=><div className="admin-nav-group" key={group.label}><small>{group.label}</small>{group.items.map(item=>{const Icon=item.icon;return <NavLink key={item.to} end={item.end} to={item.to} title={collapsed?item.label:undefined} onClick={()=>setMobileOpen(false)} className={({isActive})=>`admin-nav-link ${isActive?'active':''}`}><Icon size={17}/><span>{item.label}</span></NavLink>})}</div>)}
      <div className="admin-sidebar-bottom"><span className="admin-online-dot"/> Store workspace <span className="admin-version">OWNER</span></div>
    </aside>
    <div className="admin-main"><header className="admin-topbar"><button className="admin-icon-button admin-mobile-menu" onClick={()=>setMobileOpen(true)} aria-label="Open navigation"><Menu size={19}/></button><button className="admin-icon-button admin-collapse" onClick={()=>setCollapsed(value=>!value)} aria-label={collapsed?'Expand sidebar':'Collapse sidebar'}>{collapsed?<ChevronRight size={18}/>:<ChevronLeft size={18}/>}</button><div className="admin-breadcrumb"><span>Fab Green</span><ChevronRight size={14}/><strong>{current?.label||'Workspace'}</strong></div><div className="admin-topbar-actions"><button className="admin-icon-button admin-notifications" title="Notifications are ready for a future module"><Bell size={17}/><i/></button><Link className="admin-profile-chip" to="/admin/account"><span className="admin-avatar">{user?.fullName?.slice(0,1).toUpperCase()||'A'}</span><span><strong>{user?.fullName||'Store owner'}</strong><small>Super Admin</small></span></Link><button className="admin-logout" onClick={()=>void logout()} disabled={busy}><LogOut size={15}/><span>{busy?'Signing out…':'Sign out'}</span></button></div></header>
      {error&&<div className="admin-global-error" role="alert">{error}</div>}<main className="admin-content"><Outlet/></main><footer className="admin-footer"><span>FAB GREEN ENTERPRISES</span><span>Store operations · Sonipat, India</span></footer>
    </div>
  </div>;
}

export function AdminPlaceholderPage({title,description}:{title:string;description:string}){return <section className="admin-page"><div className="admin-page-heading"><div><span className="admin-eyebrow">STORE WORKSPACE</span><h1>{title}</h1><p>{description}</p></div><span className="admin-section-badge"><Activity size={14}/> Ready for next module</span></div><div className="admin-placeholder"><span><ClipboardList size={23}/></span><h2>{title} workspace</h2><p>This area is reserved for the dedicated {title.toLowerCase()} module. The admin navigation and access controls are already in place.</p><Link to="/admin/operations">Open current store operations <ChevronRight size={15}/></Link></div></section>}
