const express=require("express"),http=require("http"),QR=require("qrcode"),crypto=require("crypto");
const {Server}=require("socket.io");
const app=express(),server=http.createServer(app),io=new Server(server);
app.get("/healthz",(_req,res)=>res.status(200).send("ok"));
app.use(express.static("public"));
const rooms=new Map(),PORT=process.env.PORT||3000,ROUND=55000;
const makeCode=()=>crypto.randomBytes(3).toString("hex").toUpperCase();
const snapshot=r=>({code:r.code,status:r.status,remaining:r.remaining,winner:r.winner,
 players:[...r.players.values()].map(p=>({id:p.id,name:p.name,power:p.power,progress:p.progress,color:p.color,drift:p.drift}))});
function broadcast(r){io.to(r.code).emit("state",snapshot(r));}
io.on("connection",s=>{
 s.on("create-room",async(_,cb)=>{
  let c;do{c=makeCode()}while(rooms.has(c));
  const r={code:c,host:s.id,players:new Map(),status:"lobby",remaining:ROUND,winner:null,timer:null};rooms.set(c,r);s.data.room=c;s.join(c);
  const base=process.env.PUBLIC_URL||`${s.handshake.headers["x-forwarded-proto"]||"http"}://${s.handshake.headers.host}`;
  const joinUrl=`${base.replace(/\/$/,"")}/join.html?room=${c}`;
  cb({code:c,joinUrl,qr:await QR.toDataURL(joinUrl,{width:300,margin:1})});broadcast(r);
 });
 s.on("join-room",({code,name},cb)=>{
  const r=rooms.get(String(code||"").toUpperCase());
  if(!r)return cb({ok:false,error:"Комната не найдена. Попросите ведущего обновить QR-код."});
  if(r.status!=="lobby")return cb({ok:false,error:"Заезд уже начался. Подождите следующего раунда."});
  if(r.players.size>=150)return cb({ok:false,error:"Максимум 150 участников."});
  const colors=["#31d9ff","#ff3fba","#a56bff","#59ed91","#ffae42","#ff5d55","#f5e84b","#65a0ff"];
  const p={id:s.id,name:String(name||"Игрок").trim().slice(0,18)||"Игрок",power:0,progress:0,color:colors[r.players.size%colors.length],drift:0};
  r.players.set(s.id,p);s.data.room=c;s.join(c);cb({ok:true,player:{id:p.id,name:p.name,color:p.color}});broadcast(r);
 });
 s.on("power",v=>{
  const r=rooms.get(s.data.room),p=r?.players.get(s.id);if(!r||!p||r.status!=="racing")return;
  p.power=Math.max(0,Math.min(1,Number(v)||0));
 });
 s.on("start-race",()=>{
  const r=[...rooms.values()].find(x=>x.host===s.id);if(!r||r.status!=="lobby"||!r.players.size)return;
  r.status="racing";r.remaining=ROUND;r.winner=null;
  for(const p of r.players.values()){p.progress=0;p.power=0;p.drift=0;}
  let last=Date.now();broadcast(r);
  r.timer=setInterval(()=>{
   const now=Date.now(),dt=Math.min(.1,(now-last)/1000);last=now;r.remaining=Math.max(0,r.remaining-dt*1000);
   for(const p of r.players.values()){
    p.progress=Math.min(1,p.progress+(.012+p.power*.12)*dt);
    p.drift=p.power>.82&&Math.random()<.018?1:Math.max(0,p.drift-.035);
   }
   const winner=[...r.players.values()].find(p=>p.progress>=1);
   if(winner||r.remaining<=0){r.status="finished";const best=winner||[...r.players.values()].sort((a,b)=>b.progress-a.progress)[0];r.winner=best?{id:best.id,name:best.name}:null;clearInterval(r.timer);}
   broadcast(r);
  },80);
 });
 s.on("new-round",()=>{const r=[...rooms.values()].find(x=>x.host===s.id);if(!r||r.status!=="finished")return;r.status="lobby";r.remaining=ROUND;r.winner=null;for(const p of r.players.values()){p.progress=0;p.power=0;p.drift=0;}broadcast(r);});
 s.on("disconnect",()=>{const r=rooms.get(s.data.room);if(!r)return;r.players.delete(s.id);if(r.host===s.id){clearInterval(r.timer);rooms.delete(r.code);}else broadcast(r);});
});
server.listen(PORT,"0.0.0.0",()=>console.log(`Scream Race v2 on ${PORT}`));