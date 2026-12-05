import mongoose from 'mongoose';

const schema=new mongoose.Schema({
  ownerId:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true,index:true},
  studentId:{type:mongoose.Schema.Types.ObjectId,ref:'Student',required:true,index:true},
  passwordHash:{type:String,select:false},
  status:{type:String,enum:['pending_setup','active','disabled'],default:'pending_setup'},
  setupTokenHash:{type:String,select:false,index:true},setupTokenExpiresAt:{type:Date,select:false},
  sessionVersion:{type:Number,default:0},failedLoginCount:{type:Number,default:0,select:false},lockedUntil:{type:Date,select:false},
  passwordChangedAt:Date,lastLoginAt:Date,enabledBy:{type:mongoose.Schema.Types.ObjectId,ref:'User'},disabledAt:Date
},{timestamps:true});
schema.index({ownerId:1,studentId:1},{unique:true});
export default mongoose.model('StudentAuth',schema);
