import mongoose from 'mongoose';
const schema=new mongoose.Schema({ownerId:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true,index:true},classId:{type:mongoose.Schema.Types.ObjectId,ref:'Class',required:true,index:true},name:{type:String,required:true,trim:true},code:{type:String,required:true,trim:true,uppercase:true},standard:String,teacherName:String,academicYear:String,isActive:{type:Boolean,default:true}},{timestamps:true});
schema.index({ownerId:1,classId:1,code:1},{unique:true});schema.index({ownerId:1,classId:1,isActive:1});
export default mongoose.model('Subject',schema);
