export function paymentTotals(students=[],payments=[]){
  const paidBy=new Map();
  for(const payment of payments)paidBy.set(String(payment.studentId?._id||payment.studentId),(paidBy.get(String(payment.studentId?._id||payment.studentId))||0)+Number(payment.amount||0));
  const rows=students.map(student=>{const paid=paidBy.get(String(student._id))||0,expected=Number(student.finalFees||0),pending=Math.max(0,expected-paid);return{...student,totalPaid:paid,remaining:pending,status:pending===0?'Paid':paid>0?'Partially Paid':'Unpaid'}});
  const summary=rows.reduce((value,row)=>{value.expected+=Number(row.finalFees||0);value.collected+=row.totalPaid;value.pending+=row.remaining;return value},{students:rows.length,expected:0,collected:0,pending:0});
  summary.collectionRate=summary.expected?Number(((summary.collected/summary.expected)*100).toFixed(2)):0;
  return{rows,summary};
}

export function reportCharts(classes=[],students=[],payments=[]){
  const months=new Map(),modes=new Map();
  for(const payment of payments){const when=new Date(payment.paymentDate),month=Number.isNaN(when.valueOf())?'Unknown':when.toISOString().slice(0,7);months.set(month,(months.get(month)||0)+Number(payment.amount||0));modes.set(payment.paymentMode||'Other',(modes.get(payment.paymentMode||'Other')||0)+Number(payment.amount||0))}
  const classRows=classes.map(item=>{const members=students.filter(student=>String(student.classId?._id||student.classId)===String(item._id)),ids=new Set(members.map(student=>String(student._id))),expected=members.reduce((sum,student)=>sum+Number(student.finalFees||0),0),collected=payments.filter(payment=>ids.has(String(payment.studentId?._id||payment.studentId))).reduce((sum,payment)=>sum+Number(payment.amount||0),0);return{id:item._id,name:item.name,expected,collected,pending:Math.max(0,expected-collected)}});
  return{monthly:[...months].sort(([a],[b])=>a.localeCompare(b)).map(([label,value])=>({label,value})),methods:[...modes].map(([label,value])=>({label,value})),classes:classRows};
}

export function safeRegex(value=''){return String(value).replace(/[.*+?^${}()|[\]\\]/g,'\\$&').slice(0,80)}
