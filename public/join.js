const socket=io(),$=id=>document.getElementById(id);
const roomFromLink=(new URLSearchParams(location.search).get("room")||"").toUpperCase();
$("roomCodeInput").value=roomFromLink;
let player=null,audio=null,stream=null,analyser=null,data=null,raf=null,enabled=false;
$("join").onclick=()=>socket.emit("join-room",{code:$("roomCodeInput").value.trim().toUpperCase(),name:$("name").value||"Игрок"},r=>{
 if(!r.ok){$("error").textContent=r.error;return;}player=r.player;$("entry").classList.add("hidden");$("dashboard").classList.remove("hidden");$("playerName").textContent=player.name;$("playerName").style.color=player.color;$("myCar").style.filter=`drop-shadow(0 0 18px ${player.color})`;
});
$("mic").onclick=async()=>{
 try{
  stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
  audio=new(window.AudioContext||window.webkitAudioContext)();const src=audio.createMediaStreamSource(stream);
  analyser=audio.createAnalyser();analyser.fftSize=1024;src.connect(analyser);data=new Uint8Array(analyser.fftSize);enabled=true;
  $("mic").disabled=true;$("mic").textContent="МИКРОФОН АКТИВЕН";$("soundState").textContent="СЛУШАЕМ ТВОЙ ГОЛОС";measure();
 }catch(e){$("soundState").textContent="РАЗРЕШИ ДОСТУП К МИКРОФОНУ В БРАУЗЕРЕ";}
};
function measure(){
 if(!enabled)return;analyser.getByteTimeDomainData(data);let sum=0;
 for(const v of data){const n=(v-128)/128;sum+=n*n;}
 const rms=Math.sqrt(sum/data.length),dbfs=20*Math.log10(Math.max(rms,.00001));
 // Estimated display scale for fun; not a calibrated sound-pressure measurement.
 const display=Math.max(0,Math.min(100,Math.round((dbfs+60)*1.55)));
 const power=Math.max(0,Math.min(1,(rms-.018)/.18));
 $("db").textContent=display+" dB";$("meterFill").style.width=display+"%";
 $("soundState").textContent=power>.72?"🔥 ОЧЕНЬ ГРОМКО!":power>.25?"ХОРОШИЙ РАЗГОН":"ДОБАВЬ ГРОМКОСТИ!";
 socket.emit("power",power);raf=requestAnimationFrame(measure);
}
socket.on("state",s=>{
 const me=s.players.find(p=>p.id===socket.id);
 if(me){$("rank").textContent=`ПОЗИЦИЯ: ${s.players.slice().sort((a,b)=>b.progress-a.progress).findIndex(p=>p.id===socket.id)+1} / ${s.players.length}`;}
 if(s.status==="racing"){$("hint").textContent="ГОНКА ИДЁТ! КРИЧИ ГРОМЧЕ, ЧТОБЫ УСКОРИТЬСЯ!";}
 else if(s.status==="finished"){$("hint").textContent=s.winner?.id===socket.id?"🏆 ТЫ ПОБЕДИЛ!":"ФИНИШ! СМОТРИ РЕЗУЛЬТАТ НА ЭКРАНЕ.";$("rank").textContent=s.winner?.id===socket.id?"🏆 ПОБЕДИТЕЛЬ":"ЗАЕЗД ЗАВЕРШЁН";}
 else $("hint").textContent="Ты в игре. Жди сигнала ведущего!";
});
addEventListener("pagehide",()=>{enabled=false;cancelAnimationFrame(raf);stream?.getTracks().forEach(t=>t.stop());});