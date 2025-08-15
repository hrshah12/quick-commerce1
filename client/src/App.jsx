import React, { useEffect, useMemo, useState } from "react";
import './styles.css';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from "recharts";

function formatINR(n){ return new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(n); }

export default function App(){
  const [q,setQ]=useState('Lays Classic');
  const [city,setCity]=useState('blr');
  const [pincode,setPincode]=useState('560001');
  const [res,setRes]=useState({});
  const [busy,setBusy]=useState(false);

  async function search(){
    setBusy(true);
    try{
      const r=await fetch('/api/compare',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:q,city,pincode,providers:['blinkit','zepto','instamart','bbnow','jiomart'],limit:8})});
      const j=await r.json();
      setRes(j.results||{});
    }catch(e){ console.error(e); alert('search failed'); }
    finally{ setBusy(false); }
  }

  const flat = useMemo(()=> Object.entries(res).flatMap(([pid,d])=> (d.items||[]).map(it=>({ pid, provider: pid, ...it }))), [res]);
  const cheapest = useMemo(()=>{ const map={}; flat.forEach(it=>{ const k=it.pid; const tot=(it.price||0)+(it.deliveryFee||0); if(!map[k]|| tot < ((map[k].price||0)+(map[k].deliveryFee||0))) map[k]=it; }); return Object.values(map); }, [flat]);

  return (<div style={{padding:20,fontFamily:'Inter,system-ui'}}><h2>QC — Railway Full</h2><div style={{display:'flex',gap:8}}><input value={q} onChange={e=>setQ(e.target.value)} style={{flex:1}} /><button onClick={search} disabled={busy}>{busy?'Searching...':'Search'}</button></div>{busy && <div>Searching…</div>}<div style={{marginTop:12,display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(240px,1fr))',gap:12}}>{['blinkit','zepto','instamart','bbnow','jiomart'].map(pid=> (<div key={pid} style={{border:'1px solid #e6edf3',padding:8,borderRadius:8}}><h4 style={{textTransform:'capitalize'}}>{pid}</h4>{(res[pid] && res[pid].items && res[pid].items.length>0) ? res[pid].items.map(it=> (<div key={it.title+''+it.price} style={{padding:8,borderRadius:6,border:'1px solid #f1f5f9',marginBottom:8}}><div style={{fontSize:14}}>{it.title}</div><div style={{display:'flex',justifyContent:'space-between',marginTop:6}}><div><strong>{formatINR(it.price || 0)}</strong>{it.mrp? <div style={{fontSize:12,textDecoration:'line-through'}}>MRP {formatINR(it.mrp)}</div>:null}</div><div style={{fontSize:12,color:'#64748b'}}>Del {formatINR(it.deliveryFee||0)}</div></div></div>)) : <div style={{color:'#94a3b8'}}>no items</div>}</div> ))}</div>{cheapest.length>0 && (<div style={{marginTop:16}}><h4>Cheapest per provider</h4><div style={{height:220}}><ResponsiveContainer width='100%' height='100%'><BarChart data={cheapest.map(x=>({name:x.provider,price:x.price||0}))}><XAxis dataKey='name'/><YAxis/><Tooltip formatter={(v)=>formatINR(v)}/><Bar dataKey='price' /></BarChart></ResponsiveContainer></div></div>)}</div>); }