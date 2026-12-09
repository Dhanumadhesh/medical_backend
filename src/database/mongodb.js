import { MongoClient } from 'mongodb';
import { env } from '../config/env.js';

let client;
let database;

export async function connectDatabase() {
  if (env.storageMode !== 'mongodb') return;
  if (!env.mongodbUri) {
    throw new Error('Configuration error: MONGODB_URI must be set when STORAGE_MODE=mongodb. See .env.example.');
  }
  if (database) return;

  const nextClient = new MongoClient(env.mongodbUri);
  try {
    await nextClient.connect();
    await nextClient.db(env.mongodbDatabase).command({ ping: 1 });
  } catch (error) {
    await nextClient.close();
    throw error;
  }
  client = nextClient;
  database = nextClient.db(env.mongodbDatabase);
  console.log(`MongoDB connected: ${env.mongodbDatabase}`);
}

export function getDatabase() {
  if (!database) throw new Error('MongoDB is not connected.');
  return database;
}

export function getMongoClient() {
  if (!client) throw new Error('MongoDB is not connected.');
  return client;
}

export async function closeDatabase() {
  if (!client) return;
  await client.close();
  client = undefined;
  database = undefined;
}
