import {Router} from 'express';
import mongoose from 'mongoose';
import Student from '../models/Student.js';
import ClassModel from '../models/Class.js';
import Payment from '../models/StudentPayment.js';
import {authenticate,requireActiveSubscription} from '../middleware/auth.js';
import {ok,fail} from '../utils/apiResponse.js';
import {paymentTotals,reportCharts,safeRegex} from '../services/financialCalculations.js';

const router=Router();
router.use(authenticate,requireActiveSubscription);
const owner=req=>({ownerId:req.user.id});
const aggregateOwner=req=>({ownerId:new mongoose.Types.ObjectId(req.user.id)});
const validId=value=>mongoose.isValidObjectId(value);
const pageOptions=req=>({page:Math.max(1,Number(req.query.page)||1),limit:Math.min(100,Math.max(1,Number(req.query.limit)||20))});

router.get('/student-search',async(req,res)=>{
  const {page,limit}=pageOptions(req),query={...owner(req)},term=String(req.query.q||'').trim();
  if(term){const pattern=new RegExp(safeRegex(term),'i');query.$or=[{studentId:pattern},{name:pattern}]}
  if(req.query.classId){if(!validId(req.query.classId))return fail(res,'Invalid class ID.',[],400);if(!await ClassModel.exists({_id:req.query.classId,...owner(req)}))return fail(res,'Class not found.',[],404);query.classId=req.query.classId}
  const [rows,total]=await Promise.all([Student.find(query).populate('classId','name standard division').sort({name:1,studentId:1}).skip((page-1)*limit).limit(limit).lean(),Student.countDocuments(query)]),ids=rows.map(row=>row._id),paid=await Payment.aggregate([{$match:{...aggregateOwner(req),studentId:{$in:ids}}},{$group:{_id:'$studentId',total:{$sum:'$amount'},count:{$sum:1},lastPayment:{$max:'$paymentDate'}}}]),paidBy=new Map(paid.map(item=>[String(item._id),item]));
  const students=rows.map(row=>{const info=paidBy.get(String(row._id))||{total:0,count:0,lastPayment:null};return{...row,totalPaid:info.total,remaining:Math.max(0,row.finalFees-info.total),paymentCount:info.count,lastPayment:info.lastPayment}});
  ok(res,'Students found',{students,pagination:{page,limit,total,pages:Math.ceil(total/limit)}});
});

router.get('/students/:id/payment-summary',async(req,res)=>{
  if(!validId(req.params.id))return fail(res,'Invalid student ID.',[],400);
  const student=await Student.findOne({_id:req.params.id,...owner(req)}).populate('classId','name standard division').lean();
  if(!student)return fail(res,'Student was not found.',[],404);
  const payments=await Payment.find({studentId:student._id,...owner(req)}).sort({paymentDate:-1}).lean(),totalPaid=payments.reduce((sum,item)=>sum+item.amount,0);
  ok(res,'Payment summary loaded',{student:{...student,totalPaid,remaining:Math.max(0,student.finalFees-totalPaid),paymentCount:payments.length,lastPayment:payments[0]?.paymentDate||null},payments});
});

router.get('/classes/:id/workspace',async(req,res)=>{
  if(!validId(req.params.id))return fail(res,'Invalid class ID.',[],400);
  const item=await ClassModel.findOne({_id:req.params.id,...owner(req)}).lean();
  if(!item)return fail(res,'Class not found.',[],404);
  const allStudents=await Student.find({...owner(req),classId:item._id}).sort({name:1}).lean(),activeStudents=allStudents.filter(student=>student.classEnrollmentActive!==false),studentIds=allStudents.map(student=>student._id),payments=await Payment.find({...owner(req),studentId:{$in:studentIds}}).populate('studentId','studentId name classId').sort({paymentDate:-1}).lean(),financials=paymentTotals(allStudents,payments),activeRows=paymentTotals(activeStudents,payments).rows,summary={...financials.summary,students:activeStudents.length};
  ok(res,'Class workspace loaded',{class:item,summary,payments,students:activeRows});
});

router.delete('/classes/:classId/students/:studentId',async(req,res)=>{
  const {classId,studentId}=req.params;
  if(!validId(classId)||!validId(studentId))return fail(res,'Invalid class or student ID.',[],400);
  const item=await ClassModel.findOne({_id:classId,...owner(req)}).lean();
  if(!item)return fail(res,'Class not found or access unavailable.',[],404);
  const student=await Student.findOne({_id:studentId,...owner(req)}).lean();
  if(!student)return fail(res,'Student not found or access unavailable.',[],404);
  if(String(student.classId||'')!==String(item._id)||student.classEnrollmentActive===false)return fail(res,'Student is not currently assigned to this class.',[],409);
  const removed=await Student.findOneAndUpdate({_id:studentId,...owner(req),classId:item._id,classEnrollmentActive:{$ne:false}},{$set:{classEnrollmentActive:false,classRemovedAt:new Date(),classRemovedBy:req.user.id}},{new:true});
  if(!removed)return fail(res,'Student was already removed from this class.',[],409);
  ok(res,'Student removed from class. Profile, attendance and financial records were preserved.',{studentId:removed.id,classId:item._id});
});

router.get('/financial-reports',async(req,res)=>{
  const {page,limit}=pageOptions(req),studentQuery={...owner(req)},paymentFilter={...owner(req)};
  if(req.query.classId){if(!validId(req.query.classId))return fail(res,'Invalid class ID.',[],400);if(!await ClassModel.exists({_id:req.query.classId,...owner(req)}))return fail(res,'Class not found.',[],404);studentQuery.classId=req.query.classId}
  const students=await Student.find(studentQuery).populate('classId','name standard division').lean(),studentIds=students.map(item=>item._id);paymentFilter.studentId={$in:studentIds};
  if(req.query.mode)paymentFilter.paymentMode=req.query.mode;
  if(req.query.start||req.query.end){paymentFilter.paymentDate={};if(req.query.start)paymentFilter.paymentDate.$gte=new Date(`${req.query.start}T00:00:00`);if(req.query.end)paymentFilter.paymentDate.$lte=new Date(`${req.query.end}T23:59:59.999`)}
  const lifetimeFilter={...owner(req),studentId:{$in:studentIds}},[lifetimePayments,periodPayments,classes]=await Promise.all([Payment.find(lifetimeFilter).lean(),Payment.find(paymentFilter).populate({path:'studentId',select:'studentId name classId standard division',populate:{path:'classId',select:'name standard division'}}).sort({paymentDate:-1}).lean(),ClassModel.find(owner(req)).sort({name:1}).lean()]),{rows,summary}=paymentTotals(students,lifetimePayments),charts=reportCharts(classes,students,lifetimePayments),periodTotal=periodPayments.reduce((sum,item)=>sum+item.amount,0),sorted=[...periodPayments].sort((a,b)=>req.query.sort==='amount'?b.amount-a.amount:new Date(b.paymentDate)-new Date(a.paymentDate)),total=sorted.length;
  ok(res,'Financial report loaded',{summary,period:{collected:periodTotal,transactions:total,start:req.query.start||null,end:req.query.end||null},charts,pendingStudents:rows.filter(row=>row.remaining>0),payments:sorted.slice((page-1)*limit,page*limit),filters:{classId:req.query.classId||'',mode:req.query.mode||''},pagination:{page,limit,total,pages:Math.ceil(total/limit)}});
});

export default router;
