import {splitFunds} from "./splitFunds.mjs";
import "./flow.css";


export function mountFlow(el,{fund,rpc,id,live,money,address}){
  el.innerHTML='<div class="flowTop"><b>即時資金流向</b><small>同步中…</small></div><div></div>';
  const status=el.querySelector("small"),body=el.lastElementChild;
  let last=-1, previous="";
  async function update(){
    if(!el.isConnected)return;
    try{
      if(document.hidden)return;
      const blockTag=await rpc.getBlockNumber();
      if(blockTag===last)return;
      const [p,f,due]=await Promise.all(["project","financing","withdrawable"].map(name=>fund[name](id,{blockTag})));
      const {total,locked,parts}=splitFunds(p,f,due);
      const amount=n=>money(n,f.stable);
      const rows=parts.map(([label,value,color])=>`<div style="--dot:${color}">${label}<b>${amount(value)}</b></div>`);
      const html=`<div class="flowIn">贊助 ${amount(p.raised)}　＋　保證金 ${amount(f.bond)}</div>
      <div class="flowSum">合約內餘額<strong>${amount(locked)}</strong></div>
      <div class="flowBar" aria-hidden="true">${parts.map(([label,n,color])=>n?`<span title="${label} · ${amount(n)}" style="background:${color};flex:${Number(n)/Number(total)}"></span>`:"").join("")}</div>
      <div class="flowRows"><section><h4>合約內</h4>${rows.slice(0,3).join("")}</section><section><h4>已轉出</h4>${rows.slice(3).join("")}</section></div>
      <small>${f.status===4n?"保證金已併入退款池，未領部分計入未撥款池。":f.status===2n?"保證金可由發起人領回。":""}核准後尚未提領的款項仍在合約內。</small>
      ${live?`<a href="https://sepolia.etherscan.io/address/${address}" target="_blank" rel="noopener">查看平台合約 ↗</a>`:""}`;
      if(previous!==html){body.innerHTML=html;previous=html;}
      status.textContent=(live?"Sepolia":"本地")+" · #"+blockTag;
      status.title="每 12 秒檢查最新區塊";
      status.className="synced";
      last=blockTag;
    }catch{
      status.className="";
      status.textContent=last<0?"同步失敗，稍後重試":"同步延遲 · #"+last;
    }finally{
      if(el.isConnected)setTimeout(update,12000);
    }
  }
  update();
}
