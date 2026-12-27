// Removes the data created by scripts/check.js
import dns from 'node:dns';
import { MongoClient } from 'mongodb';
dns.setServers(['8.8.8.8', '1.1.1.1']);
const client = await new MongoClient(process.env.MONGO_URL).connect();
const db = client.db();
await db.collection('users').deleteMany({ email: /@test\.com$/ });
for (const n of ['predictions', 'chat']) await db.collection(n).deleteMany({ name: 'Tester' });
console.log('Test data removed');
await client.close();