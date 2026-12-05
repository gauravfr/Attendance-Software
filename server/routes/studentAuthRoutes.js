import {Router} from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import StudentAuth from '../models/StudentAuth.js';
import Student from '../models/Student.js';
import Settings from '../models/InstituteSettings.js';
import User from '../models/User.js';
import {hashToken} from '../utils/security.js';
import {studentLoginLimiter} from '../middleware/rateLimiters.js';
import {authenticateStudent,requireStudentCsrf} from '../middleware/studentAuth.js';
import {ok,fail} from '../utils/apiResponse.js';

const router=Router(),passwordPattern=/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).{10,72}$/;
const cookieOptions={httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:7*86400000,path:'/'};
const csrfOptions={httpOnly:false,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:7*86400000,path:'/'};
const generic='Invalid institute code, Student ID, or password.';
function issueSession(res,account){const csrf=crypto.randomBytes(24).toString('base64url'),token=jwt.sign({sub:account.id,kind:'student',ownerId:String(account.ownerId),studentId:String(account.studentId),sv:account.sessionVersion},process.env.JWT_SECRET,{audience:'classespro-student',expiresIn:'7d'});res.cookie('student_token',token,cookieOptions);res.cookie('student_csrf',csrf,csrfOptions)}

router.post('/login',studentLoginLimiter,async(req,res,next)=>{try{const instituteCode=String(req.body.instituteCode||'').trim().toUpperCase(),studentId=String(req.body.studentId||'').trim().toUpperCase(),password=String(req.body.password||'');if(!instituteCode||!studentId||!password)return fail(res,generic,[],401);const settings=await Settings.findOne({studentPortalCode:instituteCode}).lean(),owner=settings&&await User.findOne({_id:settings.ownerId,accountStatus:'active'}).lean(),student=owner&&await Student.findOne({ownerId:owner._id,studentId}).lean(),account=student&&await StudentAuth.findOne({ownerId:owner._id,studentId:student._id}).select('+passwordHash +failedLoginCount +lockedUntil');if(!account||account.status!=='active'||account.lockedUntil>new Date()||!account.passwordHash||!await bcrypt.compare(password,account.passwordHash)){if(account){account.failedLoginCount=(account.failedLoginCount||0)+1;if(account.failedLoginCount>=5){account.lockedUntil=new Date(Date.now()+15*60_000);account.failedLoginCount=0}await account.save()}return fail(res,generic,[],401)}account.failedLoginCount=0;account.lockedUntil=undefined;account.lastLoginAt=new Date();await account.save();issueSession(res,account);ok(res,'Student login successful.',{redirect:'/student/portal.html'})}catch(error){next(error)}});
router.post('/setup/complete',studentLoginLimiter,async(req,res,next)=>{try{const token=String(req.body.token||''),password=String(req.body.password||'');if(!token||!passwordPattern.test(password))return fail(res,'Use a password with at least 10 characters, including uppercase, lowercase, number and symbol.',[],422);const account=await StudentAuth.findOne({setupTokenHash:hashToken(token),setupTokenExpiresAt:{$gt:new Date()},status:'pending_setup'}).select('+setupTokenHash +setupTokenExpiresAt +passwordHash');if(!account)return fail(res,'Setup link is invalid, expired, or already used.',[],400);account.passwordHash=await bcrypt.hash(password,12);account.status='active';account.setupTokenHash=undefined;account.setupTokenExpiresAt=undefined;account.passwordChangedAt=new Date();account.sessionVersion+=1;await account.save();issueSession(res,account);ok(res,'Password created. Student portal is ready.',{redirect:'/student/portal.html'})}catch(error){next(error)}});
router.get('/me',authenticateStudent,(req,res)=>ok(res,'Current student',{student:{name:req.student.name,studentId:req.student.studentId},institute:{name:req.studentOwner.instituteName}}));
router.post('/password/change',authenticateStudent,requireStudentCsrf,async(req,res)=>{const current=String(req.body.currentPassword||''),password=String(req.body.password||''),account=await StudentAuth.findById(req.studentAuth.id).select('+passwordHash');if(!account?.passwordHash||!await bcrypt.compare(current,account.passwordHash))return fail(res,'Current password is incorrect.',[],400);if(!passwordPattern.test(password))return fail(res,'Use a password with at least 10 characters, including uppercase, lowercase, number and symbol.',[],422);account.passwordHash=await bcrypt.hash(password,12);account.passwordChangedAt=new Date();account.sessionVersion+=1;await account.save();res.clearCookie('student_token',cookieOptions);res.clearCookie('student_csrf',csrfOptions);ok(res,'Password changed. Sign in again on all devices.')});
router.post('/password/reset/request',studentLoginLimiter,async(req,res)=>ok(res,'If the account is eligible, contact your institute for a new secure setup link.'));
router.post('/logout',authenticateStudent,requireStudentCsrf,(req,res)=>{res.clearCookie('student_token',cookieOptions);res.clearCookie('student_csrf',csrfOptions);ok(res,'Logged out')});
export default router;
