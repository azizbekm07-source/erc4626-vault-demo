const fs = require("node:fs");
const assert = require("node:assert/strict");
const solc = require("solc");
const {ethers:E} = require("ethers");
const hh = require("hardhat");
assert.equal(hh.network.name,"hardhat");
const sources = Object.fromEntries(["DemoVault.sol","Fixtures.sol"].map(n=>[n,{content:fs.readFileSync("contracts/"+n,"utf8")}]));
const settings = {optimizer:{enabled:true,runs:200},evmVersion:"cancun",outputSelection:{"*":{"*":["abi","evm.bytecode.object"]}}};
const result = JSON.parse(solc.compile(JSON.stringify({language:"Solidity",sources,settings}),{import:p=>({contents:fs.readFileSync("node_modules/"+p,"utf8")})}));
for(const e of result.errors||[]) { console.error(e.formattedMessage); if(e.severity==="error") process.exit(1); }
const artifacts = {...result.contracts["DemoVault.sol"],...result.contracts["Fixtures.sol"]};
const U=1000000n, fmt=x=>E.formatUnits(x,6);
const tx=async x=>(await x).wait();
async function main(){
 const provider=new E.BrowserProvider(hh.network.provider);
 provider.pollingInterval=30;
 const [admin,a,b]=await Promise.all([0,1,2].map(i=>provider.getSigner(i)));
 const A=a.address,B=b.address;
 const deploy=async(name,...args)=>{
   const c=artifacts[name];
   const t=await new E.ContractFactory(c.abi,c.evm.bytecode.object,admin).deploy(...args);
   return t.waitForDeployment();
 };
 const token=await deploy("TestUSD"), strategy=await deploy("TestStrategy",token.target);
 const v=await deploy("DemoVault",token.target,strategy.target,admin.address);
 let count=0;
 const pass=s=>console.log("PASS",++count,s);
 const eq=assert.equal;
 const reject=async (call,reason)=>{
   await assert.rejects(call,e=>e.code==="CALL_EXCEPTION" && (e.data||"").startsWith(E.id(reason).slice(0,10)));
 };
 console.log("Local EVM",String((await provider.getNetwork()).chainId),"| solc",solc.version());
 eq(await v.asset(),token.target);eq(await v.decimals(),6n);eq(await v.totalAssets(),0n);pass("Asset, decimals and empty vault");
 for(const who of [a,b]){
   await tx(token.issue(who.address,2000n*U));
   await tx(token.connect(who).approve(v.target,2000n*U));
 }
 const va=v.connect(a),vb=v.connect(b);
 await tx(va.deposit(1000n*U,A));eq(await v.balanceOf(A),1000n*U);pass("Initial deposit at par");
 await reject(vb.allocate.staticCall(U),"OwnableUnauthorizedAccount(address)");pass("Only operator can allocate");
 await tx(v.allocate(800n*U));eq(await v.totalAssets(),1000n*U);eq(await token.allowance(v.target,strategy.target),0n);pass("Allocation preserves NAV and clears approval");
 await tx(token.issue(strategy.target,100n*U));
 const nav=await v.totalAssets();
 assert(nav>=1100n*U-1n && nav<=1100n*U);pass("Simulated strategy gain accrues to shares");
 const quote=await v.previewDeposit(550n*U);
 await tx(vb.deposit(550n*U,B));eq(await v.balanceOf(B),quote);assert(quote<550n*U);
 console.log("Alice deposited 1000 | simulated gain 100 | Bob deposited 550 for",fmt(quote),"shares");
 pass("Later depositor pays updated share price");
 await reject(vb.withdraw.staticCall(U,B,A),"ERC20InsufficientAllowance(address,uint256,uint256)");pass("Unapproved withdrawal rejected");
 const before=await v.balanceOf(A),burn=await v.previewWithdraw(800n*U);
 await tx(va.withdraw(800n*U,A,A));eq(before-await v.balanceOf(A),burn);eq(await token.balanceOf(A),1800n*U);eq(await token.balanceOf(v.target),0n);pass("Withdrawal sources shortfall from strategy");
 const preLoss=await v.totalAssets();
 await tx(token.simulateLoss(strategy.target,50n*U));
 assert(preLoss-await v.totalAssets()>=50n*U-1n);pass("Simulated loss reduces NAV");
 await reject(va.pause.staticCall(),"OwnableUnauthorizedAccount(address)");pass("Pause permission");
 await tx(v.pause());eq(await v.maxDeposit(A),0n);eq(await v.maxMint(B),0n);
 await reject(va.deposit.staticCall(U,A),"ERC4626ExceededMaxDeposit(address,uint256,uint256)");
 await reject(vb.mint.staticCall(U,B),"ERC4626ExceededMaxMint(address,uint256,uint256)");
 await reject(v.allocate.staticCall(U),"EnforcedPause()");pass("Pause blocks deposits, mint and allocation");
 const payout=await v.previewRedeem(20n*U);
 await tx(vb.redeem(20n*U,B,B));eq(await token.balanceOf(B),1450n*U+payout);pass("Redemption remains open while paused");
 await tx(v.recall());eq(await strategy.balanceOf(v.target),0n);await tx(v.recall());pass("Emergency recall and repeat recall");
 await tx(v.unpause());const cost=await v.previewMint(U);const bal=await token.balanceOf(A);
 await tx(va.mint(U,A));eq(bal-await token.balanceOf(A),cost);pass("Resume and mint with preview rounding");
 await tx(va.approve(B,U));await tx(vb.redeem(U,A,A));eq(await v.allowance(A,B),0n);pass("Delegated redemption spends share allowance");
 for(const who of [a,b]) await tx(v.connect(who).redeem(await v.balanceOf(who.address),who.address,who.address));
 eq(await v.totalSupply(),0n);
 const dust=await token.balanceOf(strategy.target)+await token.balanceOf(v.target);
 eq(await token.balanceOf(A)+await token.balanceOf(B)+dust,4050n*U);
 assert(dust<=5n);pass("Full exit and conservation of test tokens");
 console.log("Final balances | Alice",fmt(await token.balanceOf(A)),"Bob",fmt(await token.balanceOf(B)),"rounding residue",fmt(dust));
 await tx(v.transferOwnership(B));eq(await v.owner(),admin.address);await tx(vb.acceptOwnership());eq(await v.owner(),B);pass("Two-step operator transfer");
 // A second isolated vault exercises repeated rounding across two users.
 const s2=await deploy("TestStrategy",token.target);
 const pool=await deploy("DemoVault",token.target,s2.target,admin.address);
 for(const w of [a,b]) await tx(token.connect(w).approve(pool.target,E.MaxUint256));
 let seed=42, issued=0n;
 const rand=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return BigInt(seed%9000000+1)};
 for(let i=0;i<60;i++){
   const w=[a,b][Math.floor(i/6)%2],p=pool.connect(w),id=w.address,n=rand();
   const prior=await pool.balanceOf(id);
   switch(i%6){
     case 0: {
       const expected=await pool.previewDeposit(n+50n*U);
       await tx(p.deposit(n+50n*U,id));eq(await pool.balanceOf(id),prior+expected);break;
     }
     case 1: await tx(pool.allocate(await token.balanceOf(pool.target)));break;
     case 2: await tx(token.issue(s2.target,n));issued+=n;break;
     case 3: {
       const expected=await pool.previewWithdraw(n);
       await tx(p.withdraw(n,id,id));eq(await pool.balanceOf(id),prior-expected);break;
     }
     case 4: await tx(token.simulateLoss(s2.target,n));issued-=n;break;
     case 5: {
       const expected=await pool.previewRedeem(n),initial=await token.balanceOf(id);
       await tx(p.redeem(n,id,id));eq(await token.balanceOf(id),initial+expected);break;
     }
   }
   eq(await pool.totalSupply(),await pool.balanceOf(A)+await pool.balanceOf(B));
   const held=await token.balanceOf(pool.target)+await token.balanceOf(s2.target);
   eq(held+await token.balanceOf(A)+await token.balanceOf(B)+dust,4050n*U+issued);
   assert(await pool.totalAssets()<=held);
 }
 pass("60 deterministic local operations with share and token accounting after each step");

 console.log(count,"checks passed. Local test tokens only.");
}
main().catch(e=>{console.error(e);process.exitCode=1});


