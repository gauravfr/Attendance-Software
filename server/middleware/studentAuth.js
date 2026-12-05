import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import StudentAuth from '../models/StudentAuth.js';
import Student from '../models/Student.js';
import User from '../models/User.js';

export async function authenticateStudent(req,res,next){
  try{
    const token=req.cookies?.student_token;
    if(!token)throw new Error('missing');
    const payload=jwt.verify(token,process.env.JWT_SECRET,{audience:'classespro-student'});
    if(payload.kind!=='student')throw new Error('role');
    const account=await StudentAuth.findOne({_id:payload.sub,ownerId:payload.ownerId,studentId:payload.studentId,status:'active',sessionVersion:payload.sv});
    if(!account)throw new Error('account');
    const [student,owner]=await Promise.all([Student.findOne({_id:account.studentId,ownerId:account.ownerId}),User.findOne({_id:account.ownerId,accountStatus:'active'})]);
    if(!student||!owner)throw new Error('scope');
    req.studentAuth=account;req.student=student;req.studentOwner=owner;
    res.set('Cache-Control','no-store, private');
    next();
  }catch{return res.status(401).json({success:false,message:'Student session is invalid or expired.',errors:[]})}
}

export function requireStudentCsrf(req,res,next){
  const cookie=req.cookies?.student_csrf,header=req.get('x-csrf-token');
  if(!cookie||!header||cookie.length!==header.length)return res.status(403).json({success:false,message:'Security token is missing or invalid.',errors:[]});
  try{if(!crypto.timingSafeEqual(Buffer.from(cookie),Buffer.from(header)))throw new Error('mismatch');return next()}catch{return res.status(403).json({success:false,message:'Security token is missing or invalid.',errors:[]})}
}
