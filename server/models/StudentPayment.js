import mongoose from 'mongoose';
const schema=new mongoose.Schema({
  ownerId:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true,index:true},
  studentId:{type:mongoose.Schema.Types.ObjectId,ref:'Student',required:true,index:true},
  feeRequestId:{type:mongoose.Schema.Types.ObjectId,ref:'StudentFeeRequest',sparse:true},
  clientRequestId:{type:String,trim:true,sparse:true},paymentId:{type:String,required:true},receiptNumber:{type:String,required:true},
  amount:{type:Number,required:true,min:.01},paymentDate:{type:Date,required:true},
  paymentMode:{type:String,enum:['Cash','UPI','Card','Bank Transfer','Cheque','Other'],required:true},
  paymentProvider:String,transactionReference:{type:String,trim:true,default:''},collectedBy:{type:String,required:true},notes:String
},{timestamps:true});
schema.index({ownerId:1,studentId:1,paymentDate:-1});
schema.index({ownerId:1,receiptNumber:1},{unique:true});
schema.index({ownerId:1,paymentId:1},{unique:true});
schema.index({ownerId:1,clientRequestId:1},{unique:true,sparse:true});
schema.index({ownerId:1,feeRequestId:1},{unique:true,sparse:true});
export default mongoose.model('StudentPayment',schema);
