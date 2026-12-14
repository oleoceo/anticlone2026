// Read only on explicit request. Never issue or refresh a session here.
export function sessionCode(copy: string, installation: string) {
  return `<section id="session-code" hidden>
<h2>Avaliação de políticas</h2>
<p>Use este código sintético somente no painel local. O código fica visível por até um minuto e não dá acesso administrativo.</p>
<button type="button" style="font:inherit;min-height:48px">Mostrar código da sessão</button>
<label hidden>Código da sessão de teste<input readonly autocomplete="off" style="width:100%;box-sizing:border-box;font:inherit"></label>
<p role="status"></p>
</section>
<script>
(()=>{
if(location.origin!==${JSON.stringify(copy)}) return;
const panel=document.getElementById("session-code");
panel.hidden=false;
const button=panel.querySelector("button"),label=panel.querySelector("label"),input=panel.querySelector("input"),notice=panel.querySelector('[role=status]');
const key=${JSON.stringify("anticlone.session.v1." + installation)};
for(const name of ["pointerdown","keydown","touchstart"]) panel.addEventListener(name,event=>event.stopPropagation());
let expiry;
function hide(){clearTimeout(expiry);if(document.activeElement===input)button.focus();label.hidden=true;input.value="";notice.textContent="";button.textContent="Mostrar código da sessão"}
button.onclick=()=>{
if(!label.hidden){hide();return}
try{
const data=JSON.parse(localStorage.getItem(key));
if(typeof data?.id==="string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.id) && Number.isSafeInteger(data.lastActivity) && data.lastActivity<=Date.now() && Date.now()-data.lastActivity<86400000){
expiry=setTimeout(hide,Math.min(60000,data.lastActivity+86400000-Date.now()));label.hidden=false;input.value=data.id;input.focus();input.select();button.textContent="Ocultar código";notice.textContent="Código selecionado. Copie para o painel privado.";return;
}
}catch{}
notice.textContent="Sessão indisponível. Confira a instalação e recarregue a cópia.";
};
addEventListener("pagehide",hide);
addEventListener("storage",event=>{if(event.key===null||event.key===key)hide()});
})();
</script>`;
}
