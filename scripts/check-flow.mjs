import assert from 'node:assert/strict';
import {splitFunds} from '../web/splitFunds.mjs';
for(const [status,due,refunded,expected] of [
 [1n,20n,0n,[80n,20n,5n,0n,0n,0n]],
 [2n,0n,80n,[0n,0n,5n,20n,80n,0n]],
 [3n,0n,80n,[0n,0n,0n,20n,80n,5n]],
 [4n,0n,85n,[0n,0n,0n,20n,85n,0n]]
]){
 const {parts,total,locked}=splitFunds({raised:100n,released:20n,refunded},{status,bond:5n},due);
 assert.deepEqual(parts.map(x=>x[1]),expected);
 assert.equal(locked+expected.slice(3).reduce((a,b)=>a+b),total);
}
