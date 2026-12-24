const socket=io(),$=id=>document.getElementById(id),canvas=$("track"),ctx=canvas.getContext("2d");
let state={players:[],status:"lobby"},t=0;
socket.emit("create-room",{},d=>{$("roomCode").textContent=d.code;$("qr").src=d.qr;$("joinUrl").textContent=d.joinUrl;});
$("start").onclick=()=>socket.emit("start-race");$("again").onclick=()=>socket.emit("new-round");
socket.on("state",s=>{state=s;$("count").textContent=s.players.length;$("status").textContent=s.status==="lobby"?"ОЖИДАНИЕ ИГРОКОВ":s.status==="racing"?"🔥 ГОНКА ИДЁТ":"ФИНИШ";
$("start").disabled=!(s.status==="lobby"&&s.players.length);$("start").classList.toggle("hidden",s.status!=="lobby");$("again").classList.toggle("hidden",s.status!=="finished");
$("overlay").classList.toggle("hidden",s.status!=="lobby"||s.players.length>0);
if(s.status==="finished"&&s.winner){$("winner").textContent="🏆 ПОБЕДИТЕЛЬ: "+s.winner.name.toUpperCase();$("winner").classList.remove("hidden");}else $("winner").classList.add("hidden");});
function path(){ctx.beginPath();ctx.ellipse(550,325,400,235,0,0,Math.PI*2);ctx.ellipse(550,325,235,105,0,0,Math.PI*2,true);}
function draw(){
 t+=.016;const w=canvas.width,h=canvas.height;ctx.clearRect(0,0,w,h);
 const bg=ctx.createLinearGradient(0,0,w,h);bg.addColorStop(0,"#11102d");bg.addColorStop(1,"#070817");ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
 for(let i=0;i<65;i++){let x=(i*173)%w,y=(i*97)%h;ctx.fillStyle=i%3?"#24245a":"#4b2c77";ctx.fillRect(x,y,2,2);}
 // track outer glow, asphalt and dashed lane
 ctx.save();path();ctx.lineWidth=180;ctx.strokeStyle="#10101d";ctx.shadowColor="#18cfff";ctx.shadowBlur=20;ctx.stroke();ctx.restore();
 ctx.save();path();ctx.lineWidth=166;ctx.strokeStyle="#303344";ctx.stroke();ctx.setLineDash([20,18]);ctx.lineWidth=3;ctx.strokeStyle="#a5a6ba";ctx.stroke();ctx.restore();
 ctx.save();path();ctx.lineWidth=7;ctx.strokeStyle="#f33eae";ctx.shadowColor="#f33eae";ctx.shadowBlur=17;ctx.stroke();ctx.restore();
 // start/finish stripe
 ctx.save();ctx.translate(950,325);ctx.rotate(Math.PI/2);for(let i=0;i<8;i++){ctx.fillStyle=i%2?"#fff":"#1a1733";ctx.fillRect(-30+i*8,-84,8,168);}ctx.restore();
 ctx.fillStyle="#fff";ctx.font="bold 20px Inter,Arial";ctx.fillText("START / FINISH",835,75);
 const cars=state.players||[];
 cars.forEach((p,i)=>{
   const prog=p.progress||0,ang=-Math.PI/2+prog*Math.PI*2;
   const lane=(i%9)-4, rx=318+lane*7, ry=153+lane*4;
   const stagger=(i/9)*0.025, a=ang-stagger;
   const x=550+Math.cos(a)*rx,y=325+Math.sin(a)*ry;
   const tangent=Math.atan2(Math.cos(ang)*ry,-Math.sin(ang)*rx);
   ctx.save();ctx.translate(x,y);ctx.rotate(tangent);
   if(p.drift>0){ctx.globalAlpha=.65;ctx.strokeStyle=p.color;ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(-24,-8);ctx.lineTo(-60,-17);ctx.moveTo(-24,8);ctx.lineTo(-60,17);ctx.stroke();ctx.globalAlpha=1;}
   ctx.shadowColor=p.color;ctx.shadowBlur=18;ctx.fillStyle=p.color;ctx.beginPath();ctx.roundRect(-22,-11,44,22,7);ctx.fill();
   ctx.shadowBlur=0;ctx.fillStyle="#101426";ctx.fillRect(-8,-8,18,16);ctx.fillStyle="#d9faff";ctx.fillRect(15,-7,4,5);ctx.fillRect(15,2,4,5);
   ctx.restore();
   ctx.fillStyle="#fff";ctx.font="bold 13px Inter,Arial";ctx.textAlign="center";ctx.fillText(p.name.slice(0,13),x,y-19);
 });
 ctx.textAlign="left";ctx.fillStyle="#fff";ctx.font="bold 22px Inter,Arial";ctx.fillText(state.status==="racing"?"GO!":`${cars.length} PLAYERS`,32,42);
 if(state.status==="racing"){ctx.fillStyle="#42eaff";ctx.font="bold 18px Inter,Arial";ctx.fillText("TIME  "+Math.ceil(state.remaining/1000)+"s",32,70);}
 requestAnimationFrame(draw);
}
draw();