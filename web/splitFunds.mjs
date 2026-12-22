export function splitFunds(p,f,due){
  const total=p.raised+f.bond;
  const returned=f.status===3n?f.bond:0n;
  const held=f.status===4n?0n:f.bond-returned;
  const pool=total-held-returned-p.released-p.refunded;
  const paid=p.released-due;
  if([pool,paid,due].some(x=>x<0n))throw Error("Invalid balance");
  return {total,locked:pool+held+due,parts:[
    ["未撥款池",pool,"#16765d"],
    ["待提領撥款",due,"#6198cd"],
    ["託管保證金",held,"#deb052"],
    ["發起人已提領",paid,"#7457ad"],
    ["贊助者已領退款",p.refunded,"#ce684c"],
    ["已返還保證金",returned,"#839490"],
  ]};
}
