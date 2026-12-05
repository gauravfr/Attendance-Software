document.addEventListener('click',event=>{
  const receipt=event.target.closest('[data-action="dashboard-receipt"]');
  if(receipt)location.hash='payments';
});
