export const $=(s,r=document)=>r.querySelector(s);
export const $$=(s,r=document)=>[...r.querySelectorAll(s)];
export const money=n=>`₹${Number(n||0).toLocaleString('en-IN')}`;
export const date=d=>d?new Date(d).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}):'—';
export const escapeHTML=v=>String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));

export function toast(text,type='success'){
  let stack=$('.toast-stack');
  if(!stack){
    stack=document.createElement('div');
    stack.className='toast-stack';
    document.body.append(stack);
  }
  stack.setAttribute('aria-live',type==='error'?'assertive':'polite');
  stack.setAttribute('aria-atomic','false');
  const duplicate=[...stack.querySelectorAll('.toast')].find(item=>item.dataset.message===text&&item.dataset.type===type);
  if(duplicate){
    duplicate.animate?.([{transform:'translateY(-2px)'},{transform:'none'}],{duration:180});
    return duplicate;
  }
  const item=document.createElement('div');
  item.className=`toast ${type}`;
  item.dataset.message=text;
  item.dataset.type=type;
  item.setAttribute('role',type==='error'?'alert':'status');
  const message=document.createElement('span');
  message.textContent=text;
  const close=document.createElement('button');
  close.type='button';
  close.className='toast-close';
  close.setAttribute('aria-label','Dismiss notification');
  close.textContent='×';
  close.onclick=()=>item.remove();
  item.append(message,close);
  stack.append(item);
  const timeout=type==='error'?6000:4000;
  setTimeout(()=>item.remove(),timeout);
  return item;
}

export function busy(button,on,label='Please wait'){
  if(on){
    button.dataset.label=button.innerHTML;
    button.disabled=true;
    button.setAttribute('aria-busy','true');
    button.innerHTML=`<span class="spinner" aria-hidden="true"></span>${label}`;
  }else{
    button.disabled=false;
    button.removeAttribute('aria-busy');
    button.innerHTML=button.dataset.label||button.innerHTML;
  }
}

export function showMessage(el,text,type='error'){
  el.textContent=text;
  el.className=`message show ${type}`;
  el.setAttribute('role',type==='error'?'alert':'status');
}
