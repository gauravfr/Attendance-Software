import 'dotenv/config';
import mongoose from 'mongoose';
import {connectDatabase} from '../config/database.js';
import Payment from '../models/StudentPayment.js';
const invalid=index=>index.unique===true&&(['{"studentId":1}','{"ownerId":1,"studentId":1}'].includes(JSON.stringify(index.key)));
try{
  await connectDatabase();const collection=Payment.collection,indexes=await collection.indexes();
  console.log(`Inspecting ${collection.collectionName}:`,indexes.map(index=>index.name).join(', '));
  for(const index of indexes)if(invalid(index)){console.log(`Dropping known invalid unique index ${index.name}:`,index.key);await collection.dropIndex(index.name)}
  await collection.createIndex({ownerId:1,studentId:1,paymentDate:-1},{name:'ownerId_1_studentId_1_paymentDate_-1'});
  await collection.createIndex({ownerId:1,receiptNumber:1},{name:'ownerId_1_receiptNumber_1',unique:true});
  await collection.createIndex({ownerId:1,paymentId:1},{name:'ownerId_1_paymentId_1',unique:true});
  await collection.createIndex({ownerId:1,clientRequestId:1},{name:'ownerId_1_clientRequestId_1',unique:true,sparse:true});
  console.log('Payment indexes are correct. No payment data was changed.');
}catch(error){console.error('Payment index maintenance failed:',error.message);process.exitCode=1}finally{await mongoose.disconnect()}
